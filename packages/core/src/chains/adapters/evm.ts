import { getAddress, pad } from 'viem'
import { assetContract, type Network } from '../../assets'
import { chunk, jsonRpc, jsonRpcBatch, timed } from '../http'
import type { ChainScanner, DetectedTransfer, HealthResult, KnownPayment, PaymentRefresh, ScanCursor, ScanResult, WatchTarget } from '../types'

export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

const hexToBigInt = (hex: string | null | undefined) => (hex ? BigInt(hex) : 0n)
const toHexQuantity = (value: bigint) => `0x${value.toString(16)}`
const lower = (address: string) => address.toLowerCase()

type RpcLog = { address: string; topics: string[]; data: string; blockNumber: string; blockHash: string; transactionHash: string; logIndex: string; removed?: boolean }
type RpcBlock = { number: string; hash: string; transactions: Array<{ hash: string; from: string; to: string | null; value: string; transactionIndex: string }> }

export type EvmScannerOptions = {
  /** max block span of a single eth_getLogs call */
  logRange?: number
  /** max blocks scanned per tick (catch-up is spread over ticks) */
  maxBlocksPerTick?: number
  /** blocks re-scanned behind the cursor to survive shallow reorgs */
  reorgDepth?: number
}

type EvmCursor = {
  logsBlock?: string
  nativeBlock?: string
  /** optionId → { txid → atomic amount } of native transfers found by block scanning */
  nativeTx?: Record<string, Record<string, string>>
  /** optionId → native amount attributed by the balance safety net (atomic string) */
  nativeInternal?: Record<string, string>
}

export class EvmScanner implements ChainScanner {
  private readonly logRange: number
  private readonly maxBlocksPerTick: number
  private readonly reorgDepth: number

  constructor(readonly chain: string, readonly network: Network, private readonly rpcUrl: string, options: EvmScannerOptions = {}) {
    this.logRange = options.logRange ?? 1_000
    this.maxBlocksPerTick = options.maxBlocksPerTick ?? 2_000
    this.reorgDepth = options.reorgDepth ?? 6
  }

  private call<T>(method: string, params: unknown[] = []) {
    return jsonRpc<T>(this.rpcUrl, method, params)
  }

  async tip(): Promise<bigint> {
    return hexToBigInt(await this.call<string>('eth_blockNumber'))
  }

  async scan({ targets, cursor: rawCursor }: { targets: WatchTarget[]; cursor: ScanCursor }): Promise<ScanResult> {
    const cursor = rawCursor as EvmCursor
    const tip = await this.tip()
    const transfers: DetectedTransfer[] = []
    const startOf = (target: WatchTarget) => {
      const start = target.extra.startBlock
      return typeof start === 'string' || typeof start === 'number' ? BigInt(start) : tip - 100n
    }
    const earliest = targets.reduce<bigint | null>((min, target) => {
      const start = startOf(target)
      return min === null || start < min ? start : min
    }, null)

    // ── ERC-20 transfers ────────────────────────────────────────────────
    const tokenTargets = targets.filter(target => !target.asset.native)
    let logsFrom = cursor.logsBlock ? BigInt(cursor.logsBlock) + 1n - BigInt(this.reorgDepth) : (earliest ?? tip)
    if (earliest !== null && earliest < logsFrom && !cursor.logsBlock) logsFrom = earliest
    // the cursor may lag far behind when nothing was watched for a while: start at the oldest quote
    if (earliest !== null && earliest - BigInt(this.reorgDepth) > logsFrom) logsFrom = earliest - BigInt(this.reorgDepth)
    if (logsFrom < 0n) logsFrom = 0n
    const logsTo = tip - logsFrom > BigInt(this.maxBlocksPerTick) ? logsFrom + BigInt(this.maxBlocksPerTick) : tip
    if (tokenTargets.length) {
      const byKey = new Map<string, WatchTarget>()
      for (const target of tokenTargets) {
        const contract = assetContract(target.asset, this.network)
        if (contract) byKey.set(`${lower(contract)}:${lower(target.address)}`, target)
      }
      const contracts = [...new Set(tokenTargets.map(target => assetContract(target.asset, this.network)).filter(Boolean) as string[])]
      const recipients = [...new Set(tokenTargets.map(target => pad(lower(target.address) as `0x${string}`)))]
      for (let from = logsFrom; from <= logsTo; from += BigInt(this.logRange)) {
        const to = from + BigInt(this.logRange) - 1n > logsTo ? logsTo : from + BigInt(this.logRange) - 1n
        for (const recipientChunk of chunk(recipients, 100)) {
          const logs = await this.call<RpcLog[]>('eth_getLogs', [
            { fromBlock: toHexQuantity(from), toBlock: toHexQuantity(to), address: contracts, topics: [TRANSFER_TOPIC, null, recipientChunk] },
          ])
          for (const log of logs) {
            if (log.removed || log.topics.length < 3) continue
            const recipient = `0x${log.topics[2]!.slice(26)}`
            const target = byKey.get(`${lower(log.address)}:${lower(recipient)}`)
            if (!target) continue
            const blockNumber = hexToBigInt(log.blockNumber)
            if (blockNumber < startOf(target) - 10n) continue
            transfers.push({
              optionId: target.optionId,
              asset: target.asset.code,
              txid: log.transactionHash,
              outputIndex: Number(hexToBigInt(log.logIndex)),
              fromAddress: getAddress(`0x${log.topics[1]!.slice(26)}`),
              toAddress: target.address,
              amountAtomic: hexToBigInt(log.data === '0x' ? '0x0' : log.data),
              confirmations: Number(tip - blockNumber + 1n),
              blockNumber,
              blockHash: log.blockHash,
              detectedBy: 'scan',
            })
          }
        }
      }
    }

    // ── Native coin ─────────────────────────────────────────────────────
    const nativeTargets = targets.filter(target => target.asset.native)
    let nativeFrom = cursor.nativeBlock ? BigInt(cursor.nativeBlock) + 1n - BigInt(this.reorgDepth) : (earliest ?? tip)
    if (earliest !== null && earliest - BigInt(this.reorgDepth) > nativeFrom) nativeFrom = earliest - BigInt(this.reorgDepth)
    if (nativeFrom < 0n) nativeFrom = 0n
    // lagging far behind: skip ahead, the balance check below still catches every deposit
    if (tip - nativeFrom > 5_000n) nativeFrom = tip - 300n
    const nativeTo = tip - nativeFrom > 300n ? nativeFrom + 300n : tip
    const nativeTx: Record<string, Record<string, string>> = {}
    const nativeInternal: Record<string, string> = {}
    if (nativeTargets.length) {
      const byAddress = new Map(nativeTargets.map(target => [lower(target.address), target]))
      for (const target of nativeTargets) nativeTx[target.optionId] = { ...(cursor.nativeTx?.[target.optionId] ?? {}) }
      const blockNumbers: bigint[] = []
      for (let block = nativeFrom; block <= nativeTo; block++) blockNumbers.push(block)
      for (const group of chunk(blockNumbers, 25)) {
        const blocks = await jsonRpcBatch<RpcBlock>(this.rpcUrl, group.map(number => ({ method: 'eth_getBlockByNumber', params: [toHexQuantity(number), true] })))
        for (const block of blocks) {
          if (!block) continue
          const blockNumber = hexToBigInt(block.number)
          for (const tx of block.transactions) {
            if (!tx.to) continue
            const target = byAddress.get(lower(tx.to))
            const value = hexToBigInt(tx.value)
            if (!target || value === 0n || blockNumber < startOf(target) - 10n) continue
            transfers.push({
              optionId: target.optionId,
              asset: target.asset.code,
              txid: tx.hash,
              outputIndex: 0,
              fromAddress: getAddress(tx.from),
              toAddress: target.address,
              amountAtomic: value,
              confirmations: Number(tip - blockNumber + 1n),
              blockNumber,
              blockHash: block.hash,
              detectedBy: 'scan',
            })
            nativeTx[target.optionId]![tx.hash] = value.toString()
          }
        }
      }
      // Balance safety net: contract-internal transfers (exchange withdrawals, multisigs)
      // do not appear as top-level txs. Attribute any unexplained balance increase.
      const balances = await jsonRpcBatch<string>(this.rpcUrl, nativeTargets.map(target => ({ method: 'eth_getBalance', params: [target.address, toHexQuantity(nativeTo)] })))
      nativeTargets.forEach((target, index) => {
        const scanned = Object.values(nativeTx[target.optionId] ?? {}).reduce((sum, value) => sum + BigInt(value), 0n)
        let internal = BigInt(cursor.nativeInternal?.[target.optionId] ?? '0')
        const balance = balances[index] ? hexToBigInt(balances[index]) : null
        if (balance !== null) {
          const received = balance - target.baselineAtomic
          if (received > scanned + internal) {
            const delta = received - scanned - internal
            transfers.push({
              optionId: target.optionId,
              asset: target.asset.code,
              txid: `internal:${lower(target.address)}:${nativeTo}`,
              outputIndex: 0,
              fromAddress: '',
              toAddress: target.address,
              amountAtomic: delta,
              confirmations: Number(tip - nativeTo + 1n),
              blockNumber: nativeTo,
              detectedBy: 'balance',
            })
            internal += delta
          }
        }
        nativeInternal[target.optionId] = internal.toString()
      })
    }

    return {
      transfers,
      tip,
      complete: false,
      cursor: {
        logsBlock: (tokenTargets.length ? logsTo : tip).toString(),
        nativeBlock: (nativeTargets.length ? nativeTo : tip).toString(),
        nativeTx,
        nativeInternal,
      } satisfies EvmCursor,
    }
  }

  /** Confirmations from the stored block + receipt re-check (reorg detection). */
  async refresh(payments: KnownPayment[]): Promise<PaymentRefresh[]> {
    if (!payments.length) return []
    const tip = await this.tip()
    const real = payments.filter(payment => !payment.txid.startsWith('internal:'))
    const receipts = await jsonRpcBatch<{ blockNumber: string; blockHash: string; status: string } | null>(
      this.rpcUrl,
      real.map(payment => ({ method: 'eth_getTransactionReceipt', params: [payment.txid] })),
    )
    const receiptByTx = new Map(real.map((payment, index) => [payment.txid, receipts[index]]))
    return payments.map(payment => {
      if (payment.txid.startsWith('internal:')) {
        return { id: payment.id, confirmations: payment.blockNumber ? Number(tip - payment.blockNumber + 1n) : 0 }
      }
      const receipt = receiptByTx.get(payment.txid)
      if (!receipt || receipt.status === '0x0') return { id: payment.id, confirmations: 0, reorged: true }
      const blockNumber = hexToBigInt(receipt.blockNumber)
      return { id: payment.id, confirmations: Number(tip - blockNumber + 1n), blockNumber, blockHash: receipt.blockHash }
    })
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
    const price = await this.call<string>('eth_gasPrice').catch(() => null)
    return price ? { value: Number(hexToBigInt(price) / 1_000_000n) / 1000, unit: 'gwei' } : null
  }

  /** ERC-20 balances of `address` (used for wrong-network recovery and sweep previews). */
  async tokenBalances(address: string, contracts: string[]): Promise<Record<string, bigint>> {
    const data = `0x70a08231${pad(lower(address) as `0x${string}`).slice(2)}`
    const results = await jsonRpcBatch<string>(this.rpcUrl, contracts.map(contract => ({ method: 'eth_call', params: [{ to: contract, data }, 'latest'] })))
    return Object.fromEntries(contracts.map((contract, index) => [contract, results[index] && results[index] !== '0x' ? hexToBigInt(results[index]) : 0n]))
  }

  async nativeBalance(address: string): Promise<bigint> {
    return hexToBigInt(await this.call<string>('eth_getBalance', [address, 'latest']))
  }

  async blockNumber(): Promise<bigint> {
    return this.tip()
  }

  async getCode(address: string): Promise<string> {
    return this.call<string>('eth_getCode', [address, 'latest'])
  }
}
