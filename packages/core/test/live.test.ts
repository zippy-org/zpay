/**
 * Read-only conformance checks against real public APIs. They prove the adapters
 * parse today's response formats. Run with: LIVE=1 pnpm vitest run test/live.test.ts
 */
import { describe, expect, it } from 'vitest'
import { getAsset, getChain, type AssetDef } from '../src/assets'
import { EsploraScanner, SolanaScanner, StellarScanner, TonScanner, TronScanner, XrpScanner, fetchJson, jsonRpc, type WatchTarget } from '../src/chains'

const live = process.env.LIVE === '1'
const target = (asset: AssetDef, address: string, memo = '', extra: Record<string, unknown> = {}): WatchTarget => ({
  optionId: 'live',
  asset,
  address,
  memo,
  createdAt: new Date(Date.now() - 3 * 24 * 3600_000),
  baselineAtomic: 0n,
  extra,
})

describe.runIf(live)('live public APIs', () => {
  it('Esplora (mempool.space) BTC history', async () => {
    const scanner = new EsploraScanner('bitcoin', 'mainnet', 'https://mempool.space/api')
    const result = await scanner.scan({ targets: [target(getAsset('BTC'), 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu')], cursor: {} })
    expect(result.tip).toBeGreaterThan(900_000n)
    expect(result.transfers.length).toBeGreaterThan(0)
    expect(result.transfers.every(transfer => transfer.amountAtomic > 0n && transfer.txid.length === 64)).toBe(true)
    expect(await scanner.feeEstimate()).toMatchObject({ unit: 'sat/vB' })
  })

  it('TronGrid USDT-TRC20 receipts', async () => {
    const usdt = getAsset('USDT_TRON')
    const events = await fetchJson<{ data: Array<{ result: { to: string } ; block_timestamp: number }> }>(
      'https://api.trongrid.io/v1/contracts/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t/events?event_name=Transfer&limit=5&only_confirmed=true',
    )
    const recipient = events.data[0]!.result.to
    const { tronFromHex } = await import('../src/chains')
    const address = recipient.startsWith('T') ? recipient : tronFromHex(recipient.replace(/^0x/, '41'))
    const scanner = new TronScanner('tron', 'mainnet', 'https://api.trongrid.io', 19)
    const result = await scanner.scan({ targets: [target(usdt, address)], cursor: {} })
    expect(result.transfers.length).toBeGreaterThan(0)
    expect(result.transfers[0]!.amountAtomic).toBeGreaterThan(0n)
  })

  it('Solana SPL credit through a reference account', async () => {
    const usdc = getAsset('USDC_SOLANA')
    const rpc = getChain('solana').networks.mainnet.endpoints[0]!
    const signatures = await jsonRpc<Array<{ signature: string; err: unknown }>>(rpc, 'getSignaturesForAddress', ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', { limit: 15 }])
    let found = false
    for (const { signature, err } of signatures) {
      if (err) continue
      const tx = await jsonRpc<{ meta: { preTokenBalances: Array<{ owner: string; mint: string; uiTokenAmount: { amount: string } }>; postTokenBalances: Array<{ owner: string; mint: string; uiTokenAmount: { amount: string } }> } } | null>(
        rpc, 'getTransaction', [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }])
      const credited = tx?.meta?.postTokenBalances.find(post => {
        const pre = tx.meta.preTokenBalances.find(entry => entry.owner === post.owner && entry.mint === post.mint)
        return post.mint === 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' && BigInt(post.uiTokenAmount.amount) > BigInt(pre?.uiTokenAmount.amount ?? '0')
      })
      if (!credited) continue
      // any account of the tx works as a "reference"; real references are fresh keys with 1-2 txs,
      // so only use an owner whose 20 latest signatures still include this payment
      const recent = await jsonRpc<Array<{ signature: string }>>(rpc, 'getSignaturesForAddress', [credited.owner, { limit: 20 }])
      if (!recent.some(entry => entry.signature === signature)) continue
      const scanner = new SolanaScanner('solana', 'mainnet', rpc)
      const result = await scanner.scan({ targets: [target(usdc, credited.owner, credited.owner)], cursor: {} })
      expect(result.transfers.some(transfer => transfer.amountAtomic > 0n)).toBe(true)
      found = true
      break
    }
    expect(found).toBe(true)
  })

  it('XRPL destination-tag payment with delivered_amount', async () => {
    const xrp = getAsset('XRP')
    const account = 'rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv'
    const response = await fetchJson<{ result: { transactions: Array<{ tx_json?: { DestinationTag?: number; Destination?: string; TransactionType: string }; tx?: { DestinationTag?: number; Destination?: string; TransactionType: string }; meta: { TransactionResult: string; delivered_amount?: unknown } }> } }>(
      'https://xrplcluster.com', { body: { method: 'account_tx', params: [{ account, limit: 50 }] } })
    const tagged = response.result.transactions.find(entry => {
      const tx = entry.tx_json ?? entry.tx
      return tx?.TransactionType === 'Payment' && tx.Destination === account && tx.DestinationTag !== undefined && typeof entry.meta.delivered_amount === 'string' && entry.meta.TransactionResult === 'tesSUCCESS'
    })
    expect(tagged).toBeDefined()
    const tag = String((tagged!.tx_json ?? tagged!.tx)!.DestinationTag)
    const result = await new XrpScanner('xrp', 'mainnet', 'https://xrplcluster.com').scan({ targets: [target(xrp, account, tag)], cursor: {} })
    expect(result.transfers.length).toBeGreaterThan(0)
  })

  it('Stellar Horizon memo payments', async () => {
    const xlm = getAsset('XLM')
    const ops = await fetchJson<{ _embedded: { records: Array<{ type: string; to?: string; asset_type?: string; transaction: { memo?: string; memo_type: string } }> } }>(
      'https://horizon.stellar.org/payments?order=desc&limit=100&join=transactions')
    const payment = ops._embedded.records.find(record => record.type === 'payment' && record.asset_type === 'native' && record.transaction.memo_type === 'text' && record.to)
    expect(payment).toBeDefined()
    const result = await new StellarScanner('stellar', 'mainnet', 'https://horizon.stellar.org').scan({ targets: [target(xlm, payment!.to!, payment!.transaction.memo!)], cursor: {} })
    expect(result.transfers.length).toBeGreaterThan(0)
  })

  it('toncenter v3 reachable and parses transactions', async () => {
    const scanner = new TonScanner('ton', 'mainnet', 'https://toncenter.com/api/v3')
    const health = await scanner.health()
    expect(health.ok).toBe(true)
    const result = await scanner.scan({ targets: [target(getAsset('TON'), 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs', 'zpay-no-such-comment')], cursor: {} })
    expect(result.transfers).toHaveLength(0)
  })
})
