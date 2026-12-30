import type { AssetDef, Network } from '../assets'

/** One payment option the scanner must watch. */
export type WatchTarget = {
  optionId: string
  asset: AssetDef
  address: string
  /** destination tag / comment / Solana Pay reference / LN payment hash */
  memo: string
  createdAt: Date
  baselineAtomic: bigint
  extra: Record<string, unknown>
}

export type DetectedTransfer = {
  optionId: string
  asset: string
  txid: string
  outputIndex: number
  fromAddress: string
  toAddress: string
  amountAtomic: bigint
  confirmations: number
  blockNumber?: bigint
  blockHash?: string
  detectedBy: 'scan' | 'balance' | 'node'
  /** transfer seen on another EVM network than the one quoted (recoverable) */
  wrongNetwork?: boolean
  raw?: unknown
}

/** Opaque per-chain progress persisted in ChainState.cursor. */
export type ScanCursor = Record<string, unknown>

export type ScanResult = {
  transfers: DetectedTransfer[]
  cursor: ScanCursor
  tip: bigint | null
  /** when true, a pending payment missing from `transfers` may have been dropped */
  complete: boolean
}

export type KnownPayment = {
  id: string
  txid: string
  blockNumber: bigint | null
  blockHash: string
  status: string
}

export type PaymentRefresh = {
  id: string
  confirmations: number
  blockNumber?: bigint
  blockHash?: string
  reorged?: boolean
}

export type HealthResult = { ok: boolean; tip: bigint | null; latencyMs: number; error?: string }

export interface ChainScanner {
  readonly chain: string
  readonly network: Network
  scan(input: { targets: WatchTarget[]; cursor: ScanCursor }): Promise<ScanResult>
  /** confirmations & reorg checks for payments the scan does not re-report */
  refresh?(payments: KnownPayment[]): Promise<PaymentRefresh[]>
  health(): Promise<HealthResult>
  /** sat/vB (UTXO) or gwei-ish hint for the checkout */
  feeEstimate?(): Promise<{ value: number; unit: string } | null>
}
