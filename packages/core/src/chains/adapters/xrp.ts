import { assetContract, type Network } from '../../assets'
import { toAtomic } from '../../lib/money'
import { fetchJson, timed } from '../http'
import type { ChainScanner, DetectedTransfer, HealthResult, ScanResult, WatchTarget } from '../types'

type Amount = string | { currency: string; issuer: string; value: string }
type XrplTx = {
  hash?: string
  validated?: boolean
  ledger_index?: number
  tx?: { hash: string; TransactionType: string; Account: string; Destination?: string; DestinationTag?: number; ledger_index?: number }
  tx_json?: { TransactionType: string; Account: string; Destination?: string; DestinationTag?: number; ledger_index?: number }
  meta?: { TransactionResult: string; delivered_amount?: Amount; DeliveredAmount?: Amount }
}

/**
 * XRP Ledger: single merchant account + DestinationTag per invoice. Only
 * `delivered_amount` is trusted — the `Amount` field is a known exploit vector
 * (partial payments flag).
 */
export class XrpScanner implements ChainScanner {
  constructor(readonly chain: string, readonly network: Network, private readonly rpcUrl: string) {}

  private async call<T>(method: string, params: Record<string, unknown>): Promise<T> {
    const response = await fetchJson<{ result: T & { status?: string; error?: string } }>(this.rpcUrl, { body: { method, params: [params] } })
    if (response.result.status === 'error') throw new Error(`${method}: ${response.result.error}`)
    return response.result
  }

  async tip(): Promise<bigint> {
    // `ledger validated` works on both rippled and Clio (load-balanced public clusters mix them)
    const result = await this.call<{ ledger_index?: number; ledger?: { ledger_index: string | number } }>('ledger', { ledger_index: 'validated' })
    return BigInt(result.ledger_index ?? result.ledger?.ledger_index ?? 0)
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    const tip = await this.tip()
    const transfers: DetectedTransfer[] = []
    for (const account of new Set(targets.map(target => target.address))) {
      const mine = targets.filter(target => target.address === account)
      const result = await this.call<{ transactions: XrplTx[] }>('account_tx', { account, limit: 200, ledger_index_min: -1, ledger_index_max: -1, forward: false })
      for (const entry of result.transactions) {
        const tx = entry.tx_json ?? entry.tx
        const hash = entry.hash ?? entry.tx?.hash
        if (!tx || !hash || tx.TransactionType !== 'Payment' || tx.Destination !== account) continue
        if (entry.meta?.TransactionResult !== 'tesSUCCESS') continue
        const delivered = entry.meta.delivered_amount ?? entry.meta.DeliveredAmount
        if (delivered === undefined || delivered === 'unavailable') continue
        const target = mine.find(candidate => String(tx.DestinationTag ?? '') === candidate.memo && matchesAsset(candidate, delivered, this.network))
        if (!target) continue
        const amountAtomic = typeof delivered === 'string' ? BigInt(delivered) : toAtomic(delivered.value, target.asset.decimals)
        const ledger = entry.ledger_index ?? tx.ledger_index
        transfers.push({
          optionId: target.optionId,
          asset: target.asset.code,
          txid: hash,
          outputIndex: 0,
          fromAddress: tx.Account,
          toAddress: account,
          amountAtomic,
          confirmations: entry.validated ? 1 : 0,
          blockNumber: ledger ? BigInt(ledger) : undefined,
          detectedBy: 'scan',
        })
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
}

const matchesAsset = (target: WatchTarget, delivered: Amount, network: Network) => {
  if (target.asset.native) return typeof delivered === 'string'
  return typeof delivered === 'object' && delivered.currency === target.asset.currencyCode && delivered.issuer === assetContract(target.asset, network)
}
