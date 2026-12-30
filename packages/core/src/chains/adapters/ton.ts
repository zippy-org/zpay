import { assetContract, type Network } from '../../assets'
import { fetchJson, timed } from '../http'
import type { ChainScanner, DetectedTransfer, HealthResult, ScanResult, WatchTarget } from '../types'

type TonTx = {
  hash: string
  lt: string
  now: number
  mc_block_seqno?: number
  description?: { aborted?: boolean; compute_ph?: { success?: boolean } }
  in_msg?: { source?: string; value?: string; message_content?: { decoded?: { type?: string; comment?: string } } }
}
type JettonTransfer = {
  transaction_hash: string
  source: string
  amount: string
  jetton_master: string
  forward_payload?: string | null
  decoded_forward_payload?: { comment?: string } | null
  transaction_aborted?: boolean
}

const normalizeHash = (hash: string) => {
  try {
    return Buffer.from(hash, 'base64').toString('hex')
  } catch {
    return hash
  }
}

/** True when a base64 BOC forward payload carries `memo` as a text comment. */
export const payloadHasComment = (payload: string | null | undefined, memo: string): boolean => {
  if (!payload || !memo) return false
  try {
    return Buffer.from(payload, 'base64').includes(Buffer.from(memo, 'utf8'))
  } catch {
    return false
  }
}

/** TON via toncenter v3: one merchant wallet, invoices matched by text comment. */
export class TonScanner implements ChainScanner {
  constructor(readonly chain: string, readonly network: Network, private readonly baseUrl: string, private readonly apiKey = '') {}

  private get<T>(path: string) {
    return fetchJson<T>(`${this.baseUrl.replace(/\/+$/, '')}${path}`, { headers: this.apiKey ? { 'X-API-Key': this.apiKey } : {} })
  }

  async tip(): Promise<bigint> {
    const info = await this.get<{ last?: { seqno: number } }>('/masterchainInfo')
    return BigInt(info.last?.seqno ?? 0)
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    const tip = await this.tip()
    const transfers: DetectedTransfer[] = []
    const merchants = [...new Set(targets.map(target => target.address))]
    for (const merchant of merchants) {
      const mine = targets.filter(target => target.address === merchant)
      const since = Math.floor(Math.min(...mine.map(target => target.createdAt.getTime())) / 1000) - 600
      if (mine.some(target => target.asset.native)) {
        const { transactions = [] } = await this.get<{ transactions?: TonTx[] }>(`/transactions?account=${encodeURIComponent(merchant)}&start_utime=${since}&limit=100&sort=desc`)
        for (const tx of transactions) {
          if (tx.description?.aborted || tx.description?.compute_ph?.success === false) continue
          const comment = tx.in_msg?.message_content?.decoded?.comment?.trim()
          const target = mine.find(candidate => candidate.asset.native && comment && comment === candidate.memo)
          if (!target || !tx.in_msg?.value) continue
          transfers.push({
            optionId: target.optionId,
            asset: target.asset.code,
            txid: normalizeHash(tx.hash),
            outputIndex: 0,
            fromAddress: tx.in_msg.source ?? '',
            toAddress: merchant,
            amountAtomic: BigInt(tx.in_msg.value),
            confirmations: 1,
            blockNumber: tx.mc_block_seqno ? BigInt(tx.mc_block_seqno) : undefined,
            detectedBy: 'scan',
          })
        }
      }
      const jettonTargets = mine.filter(target => !target.asset.native)
      if (jettonTargets.length) {
        const { jetton_transfers = [] } = await this.get<{ jetton_transfers?: JettonTransfer[] }>(
          `/jetton/transfers?owner_address=${encodeURIComponent(merchant)}&direction=in&start_utime=${since}&limit=100&sort=desc`,
        )
        for (const transfer of jetton_transfers) {
          if (transfer.transaction_aborted) continue
          const target = jettonTargets.find(candidate => {
            const master = assetContract(candidate.asset, this.network)
            const sameMaster = master && (transfer.jetton_master === master || this.sameTonAddress(transfer.jetton_master, master))
            const comment = transfer.decoded_forward_payload?.comment?.trim()
            return sameMaster && (comment === candidate.memo || payloadHasComment(transfer.forward_payload, candidate.memo))
          })
          if (!target) continue
          transfers.push({
            optionId: target.optionId,
            asset: target.asset.code,
            txid: normalizeHash(transfer.transaction_hash),
            outputIndex: 0,
            fromAddress: transfer.source,
            toAddress: merchant,
            amountAtomic: BigInt(transfer.amount),
            confirmations: 1,
            detectedBy: 'scan',
          })
        }
      }
    }
    return { transfers, cursor, tip, complete: true }
  }

  /** toncenter returns raw `0:HEX` addresses; registry stores user-friendly form. */
  private sameTonAddress(raw: string, friendly: string): boolean {
    try {
      const bytes = Buffer.from(friendly.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
      const hash = bytes.subarray(2, 34).toString('hex').toUpperCase()
      return raw.toUpperCase().endsWith(hash)
    } catch {
      return false
    }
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
