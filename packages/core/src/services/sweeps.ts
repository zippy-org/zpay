import { createWalletClient, encodeFunctionData, http, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { db } from '@zpay/db'
import { DETERMINISTIC_DEPLOYER, factoryDeploymentData, paymentSalt, predictFactoryAddress, sweeperAbi } from '@zpay/contracts'
import { assetContract, assetsForChain, findAsset, getChain, networkFor, type Network } from '../assets'
import { EvmScanner } from '../chains/adapters/evm'
import { resolveEndpoint } from '../chains/registry'
import { decrypt, encrypt } from '../lib/encryption'
import { invalid, notFound } from '../lib/errors'
import { newId } from '../lib/ids'
import { dec, fromAtomic } from '../lib/money'
import { quoteRate } from '../rates/service'
import { audit } from './audit'
import type { Ctx } from './context'
import { emitEvent } from './events'
import { requirePermission } from './guard'
import { recomputeInvoice } from './invoices'
import { getEndpointOverrides } from './server'
import { customAssets, getWallet, type SmartSweepWalletConfig } from './wallets'

const evmScanner = async (chain: string, network: Network) => {
  const endpoint = resolveEndpoint(chain, network, await getEndpointOverrides())
  if (!endpoint) throw invalid('no_rpc', `No RPC configured for ${chain}`)
  return { scanner: new EvmScanner(chain, network, endpoint.url), url: endpoint.url }
}

export const factoryStatus = async (chain: string, livemode: boolean) => {
  const network = networkFor(livemode)
  const factory = predictFactoryAddress()
  const { scanner } = await evmScanner(chain, network)
  const code = await scanner.getCode(factory).catch(() => '0x')
  return {
    chain,
    network,
    factory,
    deployed: Boolean(code && code !== '0x'),
    chainId: getChain(chain).networks[network].evmChainId!,
    deployTransaction: { to: DETERMINISTIC_DEPLOYER as Address, data: factoryDeploymentData() as Hex },
  }
}

/** Deposit addresses of a SmartSweep wallet that currently hold funds. */
export const listSweepable = async (ctx: Ctx, walletId: string) => {
  const wallet = await getWallet(ctx, walletId)
  if (wallet.kind !== 'smartsweep') throw invalid('not_smartsweep', 'Only SmartSweep wallets can be swept from ZPay')
  const network = networkFor(ctx.livemode)
  const { scanner } = await evmScanner(wallet.chain, network)
  const custom = await customAssets(ctx.storeId, ctx.livemode)
  const tokens = wallet.assets.map(code => findAsset(code, custom)).filter(asset => asset && !asset.native && assetContract(asset, network))
  const addresses = await db.derivedAddress.findMany({ where: { walletId, status: 'used' }, orderBy: { index: 'desc' }, take: 200 })
  const rows = []
  for (const address of addresses) {
    const [native, balances] = await Promise.all([
      scanner.nativeBalance(address.address).catch(() => 0n),
      scanner.tokenBalances(address.address, tokens.map(token => assetContract(token!, network)!)).catch(() => ({}) as Record<string, bigint>),
    ])
    const holdings = [
      ...(native > 0n ? [{ asset: getChain(wallet.chain).nativeAsset, amount: fromAtomic(native, 18) }] : []),
      ...tokens.flatMap(token => {
        const value = balances[assetContract(token!, network)!] ?? 0n
        return value > 0n ? [{ asset: token!.code, amount: fromAtomic(value, token!.decimals) }] : []
      }),
    ]
    if (holdings.length) rows.push({ id: address.id, address: address.address, index: address.index, invoiceId: address.invoiceId, sweptAt: address.sweptAt, holdings })
  }
  return { wallet, rows, tokens: tokens.map(token => assetContract(token!, network)!) }
}

/** Transaction the merchant signs in their browser wallet (no key on the server). */
export const buildSweepTransaction = async (ctx: Ctx, walletId: string, addressIds: string[]) => {
  const wallet = await getWallet(ctx, walletId)
  if (wallet.kind !== 'smartsweep') throw invalid('not_smartsweep', 'Only SmartSweep wallets can be swept')
  if (!addressIds.length || addressIds.length > 100) throw invalid('invalid_selection', 'Select 1-100 addresses')
  const config = wallet.config as SmartSweepWalletConfig
  const network = networkFor(ctx.livemode)
  const custom = await customAssets(ctx.storeId, ctx.livemode)
  const tokens = wallet.assets.map(code => findAsset(code, custom)).filter(asset => asset && !asset.native).map(asset => assetContract(asset!, network)).filter(Boolean) as Address[]
  const addresses = await db.derivedAddress.findMany({ where: { walletId, id: { in: addressIds } } })
  if (addresses.length !== addressIds.length) throw notFound('deposit address')
  return {
    chainId: getChain(wallet.chain).networks[network].evmChainId!,
    to: config.factory as Address,
    data: encodeFunctionData({ abi: sweeperAbi, functionName: 'sweepMany', args: [config.collector as Address, addresses.map(address => paymentSalt(address.id)), tokens] }),
    addresses: addresses.map(address => address.address),
  }
}

export const recordSweep = async (ctx: Ctx, input: { walletId: string; addressIds: string[]; txid: string; initiator?: 'merchant' | 'hot_wallet' }) => {
  requirePermission(ctx, 'payouts:write')
  const wallet = await getWallet(ctx, input.walletId)
  if (!/^0x[0-9a-fA-F]{64}$/.test(input.txid)) throw invalid('invalid_txid', 'Invalid transaction hash', 'txid')
  const addresses = await db.derivedAddress.findMany({ where: { walletId: wallet.id, id: { in: input.addressIds } } })
  const sweep = await db.sweep.create({
    data: {
      id: newId('sweep'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      walletId: wallet.id,
      chain: wallet.chain,
      network: networkFor(ctx.livemode),
      addresses: addresses.map(address => address.address),
      tokens: wallet.assets,
      status: 'submitted',
      txid: input.txid,
      initiator: input.initiator ?? 'merchant',
    },
  })
  await audit(ctx, 'sweep.submitted', { type: 'sweep', id: sweep.id }, { txid: input.txid, count: addresses.length })
  return sweep
}

export const listSweeps = (ctx: Ctx) => db.sweep.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode }, orderBy: { createdAt: 'desc' }, take: 100 })

/** Worker: confirm submitted sweeps through their receipt. */
export const confirmSweeps = async () => {
  const submitted = await db.sweep.findMany({ where: { status: 'submitted' }, take: 50 })
  for (const sweep of submitted) {
    const { scanner } = await evmScanner(sweep.chain, sweep.network as Network)
    const [result] = await scanner.refresh([{ id: sweep.id, txid: sweep.txid, blockNumber: null, blockHash: '', status: 'pending' }])
    if (!result) continue
    if (result.reorged) {
      if (Date.now() - sweep.createdAt.getTime() > 30 * 60_000) await db.sweep.update({ where: { id: sweep.id }, data: { status: 'failed', error: 'Transaction not found or reverted' } })
      continue
    }
    if (result.confirmations < 1) continue
    await db.$transaction(async tx => {
      await tx.sweep.update({ where: { id: sweep.id }, data: { status: 'confirmed' } })
      await tx.derivedAddress.updateMany({ where: { walletId: sweep.walletId, address: { in: sweep.addresses } }, data: { sweptAt: new Date() } })
      await emitEvent(tx, { storeId: sweep.storeId, livemode: sweep.livemode }, 'sweep.completed', { object: 'sweep', id: sweep.id, txid: sweep.txid, chain: sweep.chain, addresses: sweep.addresses })
    })
  }
}

// ───────────── Optional hot gas wallet (automation) ─────────────

/** privateKey: string sets the gas key, null removes it, undefined keeps it (threshold-only update). */
export const setHotWallet = async (ctx: Ctx, walletId: string, input: { privateKey?: string | null; minUsd?: number }) => {
  requirePermission(ctx, 'wallets:write')
  const wallet = await getWallet(ctx, walletId)
  if (wallet.kind !== 'smartsweep') throw invalid('not_smartsweep', 'Hot wallets only automate SmartSweep wallets')
  const config = { ...(wallet.config as Record<string, unknown>) }
  if (input.privateKey === null) {
    delete config.gasKeyEncrypted
    delete config.gasAddress
  } else if (input.privateKey !== undefined) {
    const key = input.privateKey.trim().startsWith('0x') ? input.privateKey.trim() : `0x${input.privateKey.trim()}`
    if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw invalid('invalid_key', 'Expected a 32-byte hex private key', 'private_key')
    config.gasKeyEncrypted = encrypt(key)
    config.gasAddress = privateKeyToAccount(key as Hex).address
  }
  if (input.minUsd !== undefined) config.autoSweepMinUsd = input.minUsd
  await db.wallet.update({ where: { id: walletId }, data: { config: config as object } })
  await audit(ctx, input.privateKey === null ? 'wallet.hot_wallet_removed' : input.privateKey === undefined ? 'wallet.hot_wallet_threshold' : 'wallet.hot_wallet_set', { type: 'wallet', id: walletId })
  return { gasAddress: (config.gasAddress as string | undefined) ?? null }
}

/** Worker: wallets with a gas key sweep deposits worth more than `autoSweepMinUsd`. */
export const autoSweep = async () => {
  const wallets = await db.wallet.findMany({ where: { kind: 'smartsweep', enabled: true, archivedAt: null } })
  for (const wallet of wallets) {
    const config = wallet.config as SmartSweepWalletConfig & { gasKeyEncrypted?: string; autoSweepMinUsd?: number }
    if (!config.gasKeyEncrypted) continue
    const ctx: Ctx = { storeId: wallet.storeId, livemode: wallet.livemode, actor: { type: 'system' } }
    try {
      const { rows } = await listSweepable(ctx, wallet.id)
      const min = config.autoSweepMinUsd ?? 20
      const worth: string[] = []
      for (const row of rows) {
        let usd = 0
        for (const holding of row.holdings) {
          const asset = findAsset(holding.asset)
          if (!asset) continue
          usd += dec(holding.amount).mul(await quoteRate(asset.rateSymbol, 'USD', {}, asset.peg).catch(() => dec(0))).toNumber()
        }
        if (usd >= min) worth.push(row.id)
      }
      if (!worth.length) continue
      const transaction = await buildSweepTransaction(ctx, wallet.id, worth.slice(0, 50))
      const { url } = await evmScanner(wallet.chain, networkFor(wallet.livemode))
      const account = privateKeyToAccount(decrypt(config.gasKeyEncrypted) as Hex)
      const client = createWalletClient({ account, transport: http(url) })
      const txid = await client.sendTransaction({ to: transaction.to, data: transaction.data, chain: null })
      await recordSweep(ctx, { walletId: wallet.id, addressIds: worth.slice(0, 50), txid, initiator: 'hot_wallet' })
    } catch (error) {
      await db.notification.create({
        data: { id: newId('notification'), storeId: wallet.storeId, livemode: wallet.livemode, type: 'sweep.failed', title: 'Automatic sweep failed', body: (error as Error).message.slice(0, 300), link: `/dashboard/wallets/${wallet.id}` },
      })
    }
  }
}

// ───────────── Wrong-network deposits (held payments) ─────────────

/**
 * EVM addresses are identical on every EVM chain: a customer who sends USDT on BSC to
 * an address quoted on Ethereum can be refunded or swept. Such deposits are recorded
 * as `held` payments that the merchant can accept.
 */
export const detectForeignDeposits = async () => {
  const since = new Date(Date.now() - 7 * 86_400_000)
  const addresses = await db.derivedAddress.findMany({ where: { createdAt: { gt: since }, wallet: { kind: { in: ['smartsweep', 'xpub'] } } }, include: { wallet: true }, take: 300 })
  const evmChains = ['ethereum', 'bsc', 'polygon', 'arbitrum', 'optimism', 'base', 'avalanche', 'linea']
  let found = 0
  for (const address of addresses) {
    if (!evmChains.includes(address.wallet.chain) || !address.invoiceId) continue
    const network = networkFor(address.wallet.livemode)
    for (const chain of evmChains.filter(candidate => candidate !== address.wallet.chain)) {
      const stablecoins = assetsForChain(chain, network).filter(asset => !asset.native && asset.peg)
      if (!stablecoins.length) continue
      const { scanner } = await evmScanner(chain, network).catch(() => ({ scanner: null }))
      if (!scanner) continue
      const balances = await scanner.tokenBalances(address.address, stablecoins.map(asset => assetContract(asset, network)!)).catch(() => null)
      if (!balances) continue
      for (const asset of stablecoins) {
        const amount = balances[assetContract(asset, network)!] ?? 0n
        if (amount === 0n) continue
        const txid = `foreign:${chain}:${address.address.toLowerCase()}`
        const exists = await db.payment.findFirst({ where: { txid, asset: asset.code } })
        if (exists) continue
        const invoice = await db.invoice.findUnique({ where: { id: address.invoiceId } })
        if (!invoice) continue
        const rate = await quoteRate(asset.rateSymbol, invoice.currency, {}, asset.peg).catch(() => null)
        await db.payment.create({
          data: {
            id: newId('payment'),
            storeId: invoice.storeId,
            livemode: invoice.livemode,
            invoiceId: invoice.id,
            asset: asset.code,
            chain,
            network,
            txid,
            toAddress: address.address,
            amountAtomic: amount.toString(),
            amountFiat: rate ? dec(fromAtomic(amount, asset.decimals)).mul(rate).toDecimalPlaces(8).toFixed() : '0',
            rate: rate?.toFixed() ?? '0',
            confirmations: 1,
            requiredConfirmations: 1,
            status: 'held',
            detectedBy: 'balance',
            wrongNetwork: true,
          },
        })
        await db.notification.create({
          data: { id: newId('notification'), storeId: invoice.storeId, livemode: invoice.livemode, type: 'payment.wrong_network', title: 'Payment on the wrong network', body: `${fromAtomic(amount, asset.decimals)} ${asset.symbol} arrived on ${getChain(chain).name} for invoice ${invoice.number}. Review it to accept or refund.`, link: `/dashboard/payments/${invoice.id}` },
        })
        found++
      }
    }
  }
  return found
}

export const acceptHeldPayment = async (ctx: Ctx, paymentId: string) => {
  requirePermission(ctx, 'payments:write')
  const payment = await db.payment.findFirst({ where: { id: paymentId, storeId: ctx.storeId, livemode: ctx.livemode, status: 'held' } })
  if (!payment) throw notFound('held payment', paymentId)
  await db.$transaction(async tx => {
    await tx.payment.update({ where: { id: paymentId }, data: { status: 'confirmed', confirmedAt: new Date() } })
    if (payment.invoiceId) await recomputeInvoice(tx, payment.invoiceId)
  })
  await audit(ctx, 'payment.held_accepted', { type: 'payment', id: paymentId })
}

/** Deterministic SmartSweep factory address (same on every EVM chain). */
export const predictFactoryAddressSafe = () => predictFactoryAddress()
