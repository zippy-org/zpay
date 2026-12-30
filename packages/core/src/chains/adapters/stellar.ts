import { assetContract, type Network } from '../../assets'
import { toAtomic } from '../../lib/money'
import { fetchJson, timed } from '../http'
import type { ChainScanner, DetectedTransfer, HealthResult, ScanResult, WatchTarget } from '../types'

type HorizonPayment = {
  id: string
  type: string
  to?: string
  from?: string
  amount?: string
  asset_type?: string
  asset_code?: string
  asset_issuer?: string
  transaction_hash: string
  transaction_successful?: boolean
  transaction?: { memo?: string; memo_type?: string; ledger?: number; successful?: boolean }
}

/** Stellar via Horizon: single merchant account, invoices matched by MEMO_TEXT. */
export class StellarScanner implements ChainScanner {
  constructor(readonly chain: string, readonly network: Network, private readonly horizonUrl: string) {}

  private get<T>(path: string) {
    return fetchJson<T>(`${this.horizonUrl.replace(/\/+$/, '')}${path}`)
  }

  async tip(): Promise<bigint> {
    const root = await this.get<{ history_latest_ledger: number }>('/')
    return BigInt(root.history_latest_ledger)
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    const tip = await this.tip()
    const transfers: DetectedTransfer[] = []
    for (const account of new Set(targets.map(target => target.address))) {
      const mine = targets.filter(target => target.address === account)
      const page = await this.get<{ _embedded: { records: HorizonPayment[] } }>(`/accounts/${account}/payments?order=desc&limit=200&join=transactions`)
      for (const payment of page._embedded.records) {
        if (!['payment', 'path_payment_strict_receive', 'path_payment_strict_send'].includes(payment.type)) continue
        if (payment.to !== account || !payment.amount || payment.transaction?.successful === false) continue
        const memo = payment.transaction?.memo_type === 'text' ? payment.transaction.memo : undefined
        const target = mine.find(candidate => {
          if (memo !== candidate.memo) return false
          if (candidate.asset.native) return payment.asset_type === 'native'
          return payment.asset_code === candidate.asset.currencyCode && payment.asset_issuer === assetContract(candidate.asset, this.network)
        })
        if (!target) continue
        transfers.push({
          optionId: target.optionId,
          asset: target.asset.code,
          txid: payment.transaction_hash,
          outputIndex: 0,
          fromAddress: payment.from ?? '',
          toAddress: account,
          amountAtomic: toAtomic(payment.amount, target.asset.decimals),
          confirmations: 1,
          blockNumber: payment.transaction?.ledger ? BigInt(payment.transaction.ledger) : undefined,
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
