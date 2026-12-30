import type { Network } from '../../assets'
import { toAtomic } from '../../lib/money'
import { chunk, fetchJson, jsonRpc, timed } from '../http'
import type { ChainScanner, DetectedTransfer, HealthResult, ScanResult, WatchTarget } from '../types'

const normalize = (address: string) => (address.includes(':') ? address.split(':')[1]! : address).toLowerCase()

type EsploraTx = {
  txid: string
  vin: Array<{ prevout?: { scriptpubkey_address?: string } }>
  vout: Array<{ scriptpubkey_address?: string; value: number }>
  status: { confirmed: boolean; block_height?: number; block_hash?: string }
}

/** Esplora REST (mempool.space, blockstream.info, self-hosted electrs/mempool). */
export class EsploraScanner implements ChainScanner {
  constructor(readonly chain: string, readonly network: Network, private readonly baseUrl: string) {}

  private url(path: string) {
    return `${this.baseUrl.replace(/\/+$/, '')}${path}`
  }

  async tip(): Promise<bigint> {
    const response = await fetch(this.url('/blocks/tip/height'), { signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw new Error(`Esplora tip: HTTP ${response.status}`)
    return BigInt((await response.text()).trim())
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    const tip = await this.tip()
    const transfers: DetectedTransfer[] = []
    for (const group of chunk(targets, 8)) {
      const histories = await Promise.all(group.map(target => fetchJson<EsploraTx[]>(this.url(`/address/${target.address}/txs`)).then(txs => ({ target, txs }))))
      for (const { target, txs } of histories) transfers.push(...esploraTransfers(target, txs, tip))
    }
    return { transfers, cursor, tip, complete: true }
  }

  async health(): Promise<HealthResult> {
    try {
      const { value, ms } = await timed(() => this.tip())
      return { ok: true, tip: value, latencyMs: ms }
    } catch (error) {
      return { ok: false, tip: null, latencyMs: 0, error: (error as Error).message }
    }
  }

  async feeEstimate() {
    const estimates = await fetchJson<Record<string, number>>(this.url('/fee-estimates')).catch(() => null)
    const value = estimates?.['2'] ?? estimates?.['1']
    return value ? { value: Math.ceil(value), unit: 'sat/vB' } : null
  }
}

export const esploraTransfers = (target: WatchTarget, txs: EsploraTx[], tip: bigint): DetectedTransfer[] => {
  const wanted = normalize(target.address)
  const out: DetectedTransfer[] = []
  for (const tx of txs) {
    tx.vout.forEach((output, index) => {
      if (!output.scriptpubkey_address || normalize(output.scriptpubkey_address) !== wanted) return
      const height = tx.status.confirmed && tx.status.block_height !== undefined ? BigInt(tx.status.block_height) : undefined
      out.push({
        optionId: target.optionId,
        asset: target.asset.code,
        txid: tx.txid,
        outputIndex: index,
        fromAddress: tx.vin[0]?.prevout?.scriptpubkey_address ?? '',
        toAddress: target.address,
        amountAtomic: BigInt(output.value),
        confirmations: height !== undefined ? Number(tip - height + 1n) : 0,
        blockNumber: height,
        blockHash: tx.status.block_hash,
        detectedBy: 'scan',
      })
    })
  }
  return out
}

type BlockbookTx = {
  txid: string
  vin: Array<{ addresses?: string[] }>
  vout: Array<{ n: number; value: string; addresses?: string[] }>
  blockHeight: number
  blockHash?: string
  confirmations: number
}

/** Trezor Blockbook v2 (BTC, LTC, DOGE, BCH, DASH, ZEC, DGB…). */
export class BlockbookScanner implements ChainScanner {
  constructor(readonly chain: string, readonly network: Network, private readonly baseUrl: string) {}

  private url(path: string) {
    return `${this.baseUrl.replace(/\/+$/, '')}${path}`
  }

  async tip(): Promise<bigint> {
    const status = await fetchJson<{ blockbook: { bestHeight: number } }>(this.url('/api/v2'))
    return BigInt(status.blockbook.bestHeight)
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    const tip = await this.tip()
    const transfers: DetectedTransfer[] = []
    for (const group of chunk(targets, 6)) {
      const results = await Promise.all(
        group.map(target =>
          fetchJson<{ transactions?: BlockbookTx[] }>(this.url(`/api/v2/address/${encodeURIComponent(target.address)}?details=txs&pageSize=50`)).then(data => ({ target, txs: data.transactions ?? [] })),
        ),
      )
      for (const { target, txs } of results) {
        const wanted = normalize(target.address)
        for (const tx of txs) {
          for (const output of tx.vout) {
            if (!output.addresses?.some(address => normalize(address) === wanted)) continue
            transfers.push({
              optionId: target.optionId,
              asset: target.asset.code,
              txid: tx.txid,
              outputIndex: output.n,
              fromAddress: tx.vin[0]?.addresses?.[0] ?? '',
              toAddress: target.address,
              amountAtomic: BigInt(output.value),
              confirmations: Math.max(0, tx.confirmations),
              blockNumber: tx.blockHeight > 0 ? BigInt(tx.blockHeight) : undefined,
              blockHash: tx.blockHash,
              detectedBy: 'scan',
            })
          }
        }
      }
    }
    return { transfers, cursor, tip, complete: true }
  }

  async health(): Promise<HealthResult> {
    try {
      const { value, ms } = await timed(() => this.tip())
      return { ok: true, tip: value, latencyMs: ms }
    } catch (error) {
      return { ok: false, tip: null, latencyMs: 0, error: (error as Error).message }
    }
  }

  async feeEstimate() {
    const data = await fetchJson<{ result?: string }>(this.url('/api/v2/estimatefee/2')).catch(() => null)
    const perKb = data?.result ? Number(data.result) : NaN
    return Number.isFinite(perKb) && perKb > 0 ? { value: Math.ceil((perKb * 1e8) / 1000), unit: 'sat/vB' } : null
  }
}

type BitcoindTx = { address: string; category: string; amount: number; vout: number; txid: string; confirmations: number; blockhash?: string; blockheight?: number }

/**
 * Bitcoin Core (or forks) JSON-RPC with a descriptor watch-only wallet. Addresses are
 * imported on first sight with `importdescriptors addr(...)` — no xpub ever leaves ZPay.
 * URL form: http://user:pass@host:8332/wallet/zpay
 */
export class BitcoindScanner implements ChainScanner {
  private imported = new Set<string>()

  constructor(readonly chain: string, readonly network: Network, private readonly url: string) {}

  private get rpcUrl() {
    const parsed = new URL(this.url)
    parsed.username = ''
    parsed.password = ''
    return parsed.toString()
  }

  private get headers(): Record<string, string> {
    const parsed = new URL(this.url)
    return parsed.username ? { authorization: `Basic ${Buffer.from(`${decodeURIComponent(parsed.username)}:${decodeURIComponent(parsed.password)}`).toString('base64')}` } : {}
  }

  private call<T>(method: string, params: unknown[] = []) {
    return jsonRpc<T>(this.rpcUrl, method, params, this.headers)
  }

  async ensureWallet() {
    const walletName = new URL(this.url).pathname.split('/wallet/')[1]
    if (!walletName) return
    const loaded = await jsonRpc<string[]>(this.rpcUrl.replace(/\/wallet\/.*$/, '/'), 'listwallets', [], this.headers)
    if (loaded.includes(walletName)) return
    await jsonRpc(this.rpcUrl.replace(/\/wallet\/.*$/, '/'), 'loadwallet', [walletName], this.headers).catch(() =>
      jsonRpc(this.rpcUrl.replace(/\/wallet\/.*$/, '/'), 'createwallet', [walletName, true, true, '', false, true], this.headers),
    )
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    await this.ensureWallet()
    const fresh = targets.filter(target => !this.imported.has(target.address))
    if (fresh.length) {
      const descriptors = await Promise.all(
        fresh.map(async target => {
          const info = await this.call<{ descriptor: string }>('getdescriptorinfo', [`addr(${target.address})`])
          return { desc: info.descriptor, timestamp: Math.floor(target.createdAt.getTime() / 1000) - 3600, label: target.optionId }
        }),
      )
      await this.call('importdescriptors', [descriptors])
      fresh.forEach(target => this.imported.add(target.address))
    }
    const tip = BigInt(await this.call<number>('getblockcount'))
    const byAddress = new Map(targets.map(target => [normalize(target.address), target]))
    const txs = await this.call<BitcoindTx[]>('listtransactions', ['*', 1000, 0, true])
    const transfers: DetectedTransfer[] = []
    for (const tx of txs) {
      if (tx.category !== 'receive') continue
      const target = byAddress.get(normalize(tx.address))
      if (!target) continue
      transfers.push({
        optionId: target.optionId,
        asset: target.asset.code,
        txid: tx.txid,
        outputIndex: tx.vout,
        fromAddress: '',
        toAddress: target.address,
        amountAtomic: toAtomic(tx.amount.toFixed(8), 8),
        confirmations: Math.max(0, tx.confirmations),
        blockNumber: tx.blockheight !== undefined ? BigInt(tx.blockheight) : undefined,
        blockHash: tx.blockhash,
        detectedBy: 'scan',
      })
    }
    return { transfers, cursor, tip, complete: true }
  }

  async health(): Promise<HealthResult> {
    try {
      const { value, ms } = await timed(() => this.call<number>('getblockcount'))
      return { ok: true, tip: BigInt(value), latencyMs: ms }
    } catch (error) {
      return { ok: false, tip: null, latencyMs: 0, error: (error as Error).message }
    }
  }

  async feeEstimate() {
    const estimate = await this.call<{ feerate?: number }>('estimatesmartfee', [2]).catch(() => null)
    return estimate?.feerate ? { value: Math.ceil((estimate.feerate * 1e8) / 1000), unit: 'sat/vB' } : null
  }
}
