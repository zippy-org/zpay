import { assetContract, type Network } from '../../assets'
import { chunk, jsonRpc, jsonRpcBatch, timed } from '../http'
import type { ChainScanner, DetectedTransfer, HealthResult, ScanResult, WatchTarget } from '../types'

type Signature = { signature: string; slot: number; err: unknown; confirmationStatus?: 'processed' | 'confirmed' | 'finalized' }
type TokenBalance = { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string } }
type ParsedTx = {
  slot: number
  meta: { err: unknown; preBalances: number[]; postBalances: number[]; preTokenBalances?: TokenBalance[]; postTokenBalances?: TokenBalance[] } | null
  transaction: { message: { accountKeys: Array<{ pubkey: string; signer: boolean } | string> } }
}

const keyOf = (entry: { pubkey: string } | string) => (typeof entry === 'string' ? entry : entry.pubkey)

/**
 * Solana Pay: each invoice gets a unique `reference` public key added to the
 * transfer instruction; the merchant receives on a single address and no sweep
 * is ever needed. Finalized = fully confirmed.
 */
export class SolanaScanner implements ChainScanner {
  constructor(readonly chain: string, readonly network: Network, private readonly rpcUrl: string) {}

  async tip(): Promise<bigint> {
    return BigInt(await jsonRpc<number>(this.rpcUrl, 'getSlot', [{ commitment: 'confirmed' }]))
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    const tip = await this.tip()
    const transfers: DetectedTransfer[] = []
    for (const target of targets.filter(target => target.memo)) {
      const signatures = await jsonRpc<Signature[]>(this.rpcUrl, 'getSignaturesForAddress', [target.memo, { limit: 20, commitment: 'confirmed' }])
      const valid = signatures.filter(signature => !signature.err)
      for (const group of chunk(valid, 4)) {
        const txs = await this.getTransactions(group.map(signature => signature.signature))
        group.forEach((signature, index) => {
          const tx = txs[index]
          if (!tx?.meta || tx.meta.err) return
          const amount = received(tx, target, this.network)
          if (amount <= 0n) return
          const keys = tx.transaction.message.accountKeys.map(keyOf)
          transfers.push({
            optionId: target.optionId,
            asset: target.asset.code,
            txid: signature.signature,
            outputIndex: 0,
            fromAddress: keys[0] ?? '',
            toAddress: target.address,
            amountAtomic: amount,
            confirmations: signature.confirmationStatus === 'finalized' ? 32 : 1,
            blockNumber: BigInt(tx.slot),
            detectedBy: 'scan',
          })
        })
      }
    }
    return { transfers, cursor, tip, complete: true }
  }

  /**
   * Solana introduced v1 transactions: asking for `maxSupportedTransactionVersion: 0`
   * makes the RPC reject them, which would silently hide payments. Ask for the newest
   * version and fall back for older RPC nodes.
   */
  private versionSupport: 1 | 0 = 1

  private async getTransactions(signatures: string[]): Promise<Array<ParsedTx | null>> {
    const request = (version: number) =>
      jsonRpcBatch<ParsedTx>(
        this.rpcUrl,
        signatures.map(signature => ({ method: 'getTransaction', params: [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: version, commitment: 'confirmed' }] })),
      )
    const results = await request(this.versionSupport)
    if (this.versionSupport === 1 && results.length > 0 && results.every(result => result === null)) {
      const single = await jsonRpc<ParsedTx>(this.rpcUrl, 'getTransaction', [signatures[0], { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1, commitment: 'confirmed' }]).catch(
        (error: Error) => (/maxSupportedTransactionVersion|invalid/i.test(error.message) ? 'unsupported' : null),
      )
      if (single === 'unsupported') {
        this.versionSupport = 0
        return request(0)
      }
    }
    return results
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

/** Net amount credited to the merchant by a parsed transaction. */
export const received = (tx: ParsedTx, target: WatchTarget, network: Network): bigint => {
  const keys = tx.transaction.message.accountKeys.map(keyOf)
  if (target.asset.native) {
    const index = keys.indexOf(target.address)
    if (index < 0 || !tx.meta) return 0n
    return BigInt(tx.meta.postBalances[index] ?? 0) - BigInt(tx.meta.preBalances[index] ?? 0)
  }
  const mint = assetContract(target.asset, network)
  const sum = (balances: TokenBalance[] = []) =>
    balances.filter(balance => balance.mint === mint && balance.owner === target.address).reduce((total, balance) => total + BigInt(balance.uiTokenAmount.amount), 0n)
  return sum(tx.meta?.postTokenBalances) - sum(tx.meta?.preTokenBalances)
}
