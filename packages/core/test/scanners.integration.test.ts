import { createPublicClient, createWalletClient, http, parseEther, type Address } from 'viem'
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts'
import { foundry } from 'viem/chains'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  DETERMINISTIC_DEPLOYER,
  ZPayTestTokenArtifact,
  factoryDeploymentData,
  paymentSalt,
  predictDepositAddress,
  predictFactoryAddress,
  sweeperAbi,
} from '@zpay/contracts'
import type { AssetDef } from '../src/assets'
import { BitcoindScanner, EvmScanner, jsonRpc, type WatchTarget } from '../src/chains'

const ANVIL = process.env.ANVIL_URL ?? 'http://127.0.0.1:8545'
const BITCOIND = process.env.BITCOIND_URL ?? 'http://zpay:zpay@127.0.0.1:18443'

const reachable = async (fn: () => Promise<unknown>) => fn().then(() => true, () => false)

describe('EvmScanner on anvil', () => {
  const publicClient = createPublicClient({ chain: foundry, transport: http(ANVIL) })
  const relayer = createWalletClient({ chain: foundry, transport: http(ANVIL), account: privateKeyToAccount('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80') })
  const erc20 = ZPayTestTokenArtifact.abi as never
  let available = false
  let token: Address

  beforeAll(async () => {
    available = await reachable(() => publicClient.getChainId())
    if (!available) return
    const factory = predictFactoryAddress()
    if (!(await publicClient.getCode({ address: factory }))) {
      await relayer.sendTransaction({ to: DETERMINISTIC_DEPLOYER, data: factoryDeploymentData() }).then(hash => publicClient.waitForTransactionReceipt({ hash }))
    }
    const hash = await relayer.deployContract({ abi: erc20, bytecode: ZPayTestTokenArtifact.bytecode })
    token = (await publicClient.waitForTransactionReceipt({ hash })).contractAddress!
  })

  it('detects ERC-20, native and contract-internal deposits exactly once', async ({ skip }) => {
    if (!available) skip()
    const tokenAsset: AssetDef = { code: 'TUSD_ETHEREUM', symbol: 'TUSD', name: 'Test USD', chain: 'ethereum', decimals: 6, native: false, contract: { testnet: token }, rateSymbol: 'USDT', peg: 'USD', color: '#000', rank: 1 }
    const ethAsset: AssetDef = { code: 'ETH', symbol: 'ETH', name: 'Ether', chain: 'ethereum', decimals: 18, native: true, rateSymbol: 'ETH', color: '#000', rank: 1 }
    const startBlock = await publicClient.getBlockNumber()
    const tokenDeposit = privateKeyToAccount(generatePrivateKey()).address
    const nativeDeposit = privateKeyToAccount(generatePrivateKey()).address
    const collector = privateKeyToAccount(generatePrivateKey()).address
    const target = (optionId: string, asset: AssetDef, address: string): WatchTarget => ({
      optionId,
      asset,
      address,
      memo: '',
      createdAt: new Date(),
      baselineAtomic: 0n,
      extra: { startBlock: startBlock.toString() },
    })
    const targets = [target('opt_token', tokenAsset, tokenDeposit), target('opt_native', ethAsset, nativeDeposit), target('opt_internal', ethAsset, collector)]

    const mintHash = await relayer.writeContract({ address: token, abi: erc20, functionName: 'mint', args: [relayer.account.address, 10_000_000n] })
    await publicClient.waitForTransactionReceipt({ hash: mintHash })
    const tokenTx = await relayer.writeContract({ address: token, abi: erc20, functionName: 'transfer', args: [tokenDeposit, 7_500_000n] })
    await publicClient.waitForTransactionReceipt({ hash: tokenTx })
    const nativeTx = await relayer.sendTransaction({ to: nativeDeposit, value: parseEther('0.25') })
    await publicClient.waitForTransactionReceipt({ hash: nativeTx })
    // internal transfer: the sweeper contract forwards ETH to the collector
    const factory = predictFactoryAddress()
    const salt = paymentSalt(`scan-${Date.now()}`)
    await relayer.sendTransaction({ to: predictDepositAddress(factory, collector, salt), value: parseEther('0.1') }).then(hash => publicClient.waitForTransactionReceipt({ hash }))
    await relayer.writeContract({ address: factory, abi: sweeperAbi, functionName: 'sweep', args: [collector, salt, []] }).then(hash => publicClient.waitForTransactionReceipt({ hash }))

    const scanner = new EvmScanner('ethereum', 'testnet', ANVIL, { logRange: 50 })
    const first = await scanner.scan({ targets, cursor: {} })
    const byOption = (id: string) => first.transfers.filter(transfer => transfer.optionId === id)

    expect(byOption('opt_token')).toHaveLength(1)
    expect(byOption('opt_token')[0]).toMatchObject({ txid: tokenTx, amountAtomic: 7_500_000n, detectedBy: 'scan' })
    expect(byOption('opt_native')).toHaveLength(1)
    expect(byOption('opt_native')[0]).toMatchObject({ txid: nativeTx, amountAtomic: parseEther('0.25') })
    expect(byOption('opt_internal')).toHaveLength(1)
    expect(byOption('opt_internal')[0]).toMatchObject({ amountAtomic: parseEther('0.1'), detectedBy: 'balance' })

    // next tick: overlapping rescans must not attribute the same coins twice
    await relayer.sendTransaction({ to: collector, value: 1n }).then(hash => publicClient.waitForTransactionReceipt({ hash }))
    const second = await scanner.scan({ targets, cursor: first.cursor })
    const internal = second.transfers.filter(transfer => transfer.optionId === 'opt_internal')
    expect(internal.reduce((sum, transfer) => sum + transfer.amountAtomic, 0n)).toBe(1n)

    const refreshed = await scanner.refresh([{ id: 'p1', txid: tokenTx, blockNumber: null, blockHash: '', status: 'pending' }])
    expect(refreshed[0]!.confirmations).toBeGreaterThanOrEqual(1)
    expect(refreshed[0]!.reorged).toBeUndefined()
  })
})

describe('BitcoindScanner on regtest', () => {
  let available = false
  const node = new URL(BITCOIND)
  const rpc = <T>(method: string, params: unknown[] = [], wallet?: string) => {
    const url = new URL(BITCOIND)
    url.username = ''
    url.password = ''
    if (wallet) url.pathname = `/wallet/${wallet}`
    return jsonRpc<T>(url.toString(), method, params, { authorization: `Basic ${Buffer.from(`${node.username}:${node.password}`).toString('base64')}` })
  }

  beforeAll(async () => {
    available = await reachable(() => rpc('getblockcount'))
    if (!available) return
    const wallets = await rpc<string[]>('listwallets')
    for (const name of ['miner', 'merchant']) {
      if (!wallets.includes(name)) await rpc('createwallet', [name]).catch(() => rpc('loadwallet', [name]))
    }
    const balance = await rpc<number>('getbalance', [], 'miner')
    if (balance < 1) {
      const address = await rpc<string>('getnewaddress', [], 'miner')
      await rpc('generatetoaddress', [101, address])
    }
  })

  it('imports the address, sees the mempool tx, then counts confirmations', async ({ skip }) => {
    if (!available) skip()
    const address = await rpc<string>('getnewaddress', [], 'merchant')
    const btc: AssetDef = { code: 'BTC', symbol: 'BTC', name: 'Bitcoin', chain: 'bitcoin', decimals: 8, native: true, rateSymbol: 'BTC', color: '#000', rank: 1 }
    const target: WatchTarget = { optionId: 'opt_btc', asset: btc, address, memo: '', createdAt: new Date(), baselineAtomic: 0n, extra: {} }
    const scanner = new BitcoindScanner('bitcoin', 'testnet', `${BITCOIND}/wallet/zpaywatch`)

    expect((await scanner.scan({ targets: [target], cursor: {} })).transfers).toHaveLength(0)
    const txid = await rpc<string>('sendtoaddress', [address, 0.4321], 'miner')
    const pending = await scanner.scan({ targets: [target], cursor: {} })
    expect(pending.transfers).toHaveLength(1)
    expect(pending.transfers[0]).toMatchObject({ txid, amountAtomic: 43_210_000n, confirmations: 0 })

    await rpc('generatetoaddress', [2, await rpc<string>('getnewaddress', [], 'miner')])
    const confirmed = await scanner.scan({ targets: [target], cursor: {} })
    expect(confirmed.transfers[0]!.confirmations).toBe(2)
    expect(confirmed.transfers[0]!.blockNumber).toBeDefined()
  })
})
