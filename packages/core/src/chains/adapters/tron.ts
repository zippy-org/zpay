import { assetContract, type Network } from '../../assets'
import { env } from '../../lib/env'
import { tronFromHex } from '../derivation/tron'
import { chunk, fetchJson, timed } from '../http'
import type { ChainScanner, DetectedTransfer, HealthResult, ScanResult, WatchTarget } from '../types'

type Trc20Tx = { transaction_id: string; token_info: { address: string }; block_timestamp: number; from: string; to: string; value: string; type: string }
type TrxTx = {
  txID: string
  blockNumber: number
  block_timestamp: number
  ret?: Array<{ contractRet: string }>
  raw_data: { contract: Array<{ type: string; parameter: { value: { amount?: number; owner_address?: string; to_address?: string } } }> }
}

/**
 * TronGrid v1 (or a self-hosted java-tron + event server exposing the same API).
 * Every account endpoint is queried twice: all transfers, then `only_confirmed`
 * (solidified blocks, ~19 confirmations) to know which ones are final.
 */
export class TronScanner implements ChainScanner {
  constructor(readonly chain: string, readonly network: Network, private readonly baseUrl: string, private readonly requiredConfirmations: number) {}

  private get headers(): Record<string, string> {
    return env.tronGridApiKey ? { 'TRON-PRO-API-KEY': env.tronGridApiKey } : {}
  }

  private get<T>(path: string) {
    return fetchJson<T>(`${this.baseUrl.replace(/\/+$/, '')}${path}`, { headers: this.headers })
  }

  async tip(): Promise<bigint> {
    const block = await fetchJson<{ block_header: { raw_data: { number: number } } }>(`${this.baseUrl.replace(/\/+$/, '')}/wallet/getnowblock`, { method: 'POST', body: {}, headers: this.headers })
    return BigInt(block.block_header.raw_data.number)
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    const tip = await this.tip()
    const transfers: DetectedTransfer[] = []
    for (const group of chunk(targets, 4)) {
      await Promise.all(group.map(async target => transfers.push(...(await this.scanTarget(target, tip)))))
    }
    return { transfers, cursor, tip, complete: true }
  }

  private async scanTarget(target: WatchTarget, tip: bigint): Promise<DetectedTransfer[]> {
    const since = target.createdAt.getTime() - 10 * 60_000
    const out: DetectedTransfer[] = []
    if (target.asset.native) {
      const query = `/v1/accounts/${target.address}/transactions?only_to=true&limit=50&min_timestamp=${since}`
      const [all, confirmed] = await Promise.all([
        this.get<{ data?: TrxTx[] }>(query),
        this.get<{ data?: TrxTx[] }>(`${query}&only_confirmed=true`),
      ])
      const final = new Set((confirmed.data ?? []).map(tx => tx.txID))
      for (const tx of all.data ?? []) {
        const contract = tx.raw_data.contract[0]
        if (contract?.type !== 'TransferContract' || tx.ret?.[0]?.contractRet !== 'SUCCESS') continue
        const value = contract.parameter.value
        if (!value.to_address || tronFromHex(value.to_address) !== target.address) continue
        out.push({
          optionId: target.optionId,
          asset: target.asset.code,
          txid: tx.txID,
          outputIndex: 0,
          fromAddress: value.owner_address ? tronFromHex(value.owner_address) : '',
          toAddress: target.address,
          amountAtomic: BigInt(value.amount ?? 0),
          confirmations: final.has(tx.txID) ? Math.max(this.requiredConfirmations, Number(tip) - tx.blockNumber + 1) : 0,
          blockNumber: tx.blockNumber ? BigInt(tx.blockNumber) : undefined,
          detectedBy: 'scan',
        })
      }
      return out
    }
    const contract = assetContract(target.asset, this.network)
    if (!contract) return out
    const query = `/v1/accounts/${target.address}/transactions/trc20?only_to=true&limit=50&contract_address=${contract}&min_timestamp=${since}`
    const [all, confirmed] = await Promise.all([
      this.get<{ data?: Trc20Tx[] }>(query),
      this.get<{ data?: Trc20Tx[] }>(`${query}&only_confirmed=true`),
    ])
    const final = new Set((confirmed.data ?? []).map(tx => tx.transaction_id))
    const seen = new Map<string, number>()
    for (const tx of all.data ?? []) {
      if (tx.type !== 'Transfer' || tx.to !== target.address || tx.token_info.address !== contract) continue
      const index = seen.get(tx.transaction_id) ?? 0
      seen.set(tx.transaction_id, index + 1)
      out.push({
        optionId: target.optionId,
        asset: target.asset.code,
        txid: tx.transaction_id,
        outputIndex: index,
        fromAddress: tx.from,
        toAddress: target.address,
        amountAtomic: BigInt(tx.value),
        confirmations: final.has(tx.transaction_id) ? this.requiredConfirmations : 0,
        detectedBy: 'scan',
      })
    }
    return out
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
