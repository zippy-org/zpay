import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createPublicClient, createWalletClient, http, type Address } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { foundry } from 'viem/chains'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { db } from '@zpay/db'
import { DETERMINISTIC_DEPLOYER, ZPayTestTokenArtifact, factoryDeploymentData, predictFactoryAddress } from '@zpay/contracts'
import {
  addCustomToken,
  buildSweepTransaction,
  confirmSweeps,
  createInvoice,
  createWallet,
  createWebhookEndpoint,
  getInvoice,
  listSweepable,
  processWebhookDeliveries,
  quoteInvoice,
  recordSweep,
  scanAllChains,
  verifySignature,
} from '../src'
import { seedRates, setupStore } from './fixtures'

const ANVIL = process.env.ANVIL_URL ?? 'http://127.0.0.1:8545'
const publicClient = createPublicClient({ chain: foundry, transport: http(ANVIL) })
const relayer = createWalletClient({ chain: foundry, transport: http(ANVIL), account: privateKeyToAccount('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80') })
const erc20 = ZPayTestTokenArtifact.abi as never

type Received = { headers: IncomingMessage['headers']; body: string }
const received: Received[] = []
const server = createServer((request, response) => {
  let body = ''
  request.on('data', chunk => (body += chunk))
  request.on('end', () => {
    received.push({ headers: request.headers, body })
    response.writeHead(200).end('ok')
  })
})

let available = false
let token: Address

beforeAll(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  available = await publicClient.getChainId().then(() => true, () => false)
  if (!available) return
  const factory = predictFactoryAddress()
  if (!(await publicClient.getCode({ address: factory }))) {
    await relayer.sendTransaction({ to: DETERMINISTIC_DEPLOYER, data: factoryDeploymentData() }).then(hash => publicClient.waitForTransactionReceipt({ hash }))
  }
  const hash = await relayer.deployContract({ abi: erc20, bytecode: ZPayTestTokenArtifact.bytecode })
  token = (await publicClient.waitForTransactionReceipt({ hash })).contractAddress!
  await relayer.writeContract({ address: token, abi: erc20, functionName: 'mint', args: [relayer.account.address, 1_000_000_000n] }).then(h => publicClient.waitForTransactionReceipt({ hash: h }))
})

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

describe('end-to-end: USDT on an EVM chain through SmartSweep', () => {
  it('quotes, detects, settles, notifies and sweeps', async ({ skip }) => {
    if (!available) skip()
    await seedRates()
    const { test: ctx } = await setupStore('Anvil Shop')
    const collector = privateKeyToAccount(generatePrivateKey()).address

    const custom = await addCustomToken(ctx, { chain: 'ethereum', contract: token, symbol: 'USDT', name: 'Tether (test)', decimals: 6 })
    const assetCode = `USDT_ETHEREUM_${custom.contract.slice(-6).toUpperCase()}`
    const wallet = await createWallet(ctx, { chain: 'ethereum', kind: 'smartsweep', collector, assets: [assetCode] })
    expect(wallet.assets).toEqual([assetCode])

    const port = (server.address() as AddressInfo).port
    const { secret } = await createWebhookEndpoint(ctx, { url: `http://127.0.0.1:${port}/hook`, enabledEvents: ['*'] })

    const invoice = await createInvoice(ctx, { amount: '25.00', currency: 'USD', customerEmail: 'buyer@example.com', orderId: 'order-42' })
    expect(invoice.status).toBe('open')
    expect(invoice.number).toMatch(/^TEST-\d{6}$/)

    const option = await quoteInvoice(ctx.storeId, false, invoice.id, assetCode)
    expect(option.amountAtomic.toString()).toBe('25000000')
    expect(option.paymentUri).toContain('/transfer?address=')
    // the same quote is returned while the rate is locked
    expect((await quoteInvoice(ctx.storeId, false, invoice.id, assetCode)).id).toBe(option.id)

    // pay 10, then 15: partial first, then settled
    const pay = (amount: bigint) =>
      relayer.writeContract({ address: token, abi: erc20, functionName: 'transfer', args: [option.address as Address, amount] }).then(hash => publicClient.waitForTransactionReceipt({ hash }))
    await pay(10_000_000n)
    await scanAllChains()
    let state = await getInvoice(ctx, invoice.id)
    expect(state.status).toBe('open')
    expect(state.exception).toBe('underpaid')
    expect(state.amountPaid.toString()).toBe('10')

    await pay(15_000_000n)
    await scanAllChains()
    state = await getInvoice(ctx, invoice.id)
    expect(state.status).toBe('paid')
    expect(state.exception).toBe('none')
    expect(state.payments).toHaveLength(2)
    expect(state.payments.every(payment => payment.status === 'confirmed')).toBe(true)

    // webhooks: every event delivered with a valid Stripe-style signature
    await processWebhookDeliveries(100)
    const types = received.map(entry => JSON.parse(entry.body).type)
    expect(types).toEqual(expect.arrayContaining(['invoice.created', 'invoice.payment_detected', 'invoice.payment_confirmed', 'invoice.underpaid', 'invoice.paid']))
    for (const entry of received) expect(verifySignature(secret, entry.body, String(entry.headers['zpay-signature']))).toBe(true)
    expect(verifySignature('whsec_wrong', received[0]!.body, String(received[0]!.headers['zpay-signature']))).toBe(false)

    // sweep: build the browser-wallet transaction, broadcast it, confirm it
    const sweepable = await listSweepable(ctx, wallet.id)
    expect(sweepable.rows).toHaveLength(1)
    expect(sweepable.rows[0]!.holdings[0]).toMatchObject({ asset: assetCode, amount: '25' })
    const transaction = await buildSweepTransaction(ctx, wallet.id, [sweepable.rows[0]!.id])
    const hash = await relayer.sendTransaction({ to: transaction.to, data: transaction.data })
    await publicClient.waitForTransactionReceipt({ hash })
    await recordSweep(ctx, { walletId: wallet.id, addressIds: [sweepable.rows[0]!.id], txid: hash })
    await confirmSweeps()
    expect((await db.sweep.findFirstOrThrow({ where: { txid: hash } })).status).toBe('confirmed')
    expect(await publicClient.readContract({ address: token, abi: erc20, functionName: 'balanceOf', args: [collector] })).toBe(25_000_000n)
  })
})
