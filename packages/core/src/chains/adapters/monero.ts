import { createHash, randomBytes } from 'node:crypto'
import type { Network } from '../../assets'
import { timed } from '../http'
import type { ChainScanner, DetectedTransfer, HealthResult, ScanResult, WatchTarget } from '../types'

export type MoneroConfig = { url: string; username?: string; password?: string; accountIndex?: number }

const md5 = (value: string) => createHash('md5').update(value).digest('hex')

/** monero-wallet-rpc JSON-RPC with optional HTTP Digest auth (--rpc-login). */
export class MoneroRpc {
  private nonceCount = 0

  constructor(private readonly config: MoneroConfig) {}

  async call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const url = `${this.config.url.replace(/\/+$/, '')}/json_rpc`
    const body = JSON.stringify({ jsonrpc: '2.0', id: '0', method, params })
    let response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(20_000) })
    if (response.status === 401 && this.config.username) {
      const challenge = response.headers.get('www-authenticate') ?? ''
      response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: this.digest(challenge, new URL(url).pathname) },
        body,
        signal: AbortSignal.timeout(20_000),
      })
    }
    if (!response.ok) throw new Error(`monero-wallet-rpc ${method}: HTTP ${response.status}`)
    const json = (await response.json()) as { result?: T; error?: { message: string } }
    if (json.error) throw new Error(`monero-wallet-rpc ${method}: ${json.error.message}`)
    return json.result as T
  }

  private digest(challenge: string, uri: string): string {
    const field = (name: string) => challenge.match(new RegExp(`${name}="?([^",]+)"?`))?.[1] ?? ''
    const realm = field('realm')
    const nonce = field('nonce')
    const qop = field('qop') ? 'auth' : ''
    const nc = (++this.nonceCount).toString(16).padStart(8, '0')
    const cnonce = randomBytes(8).toString('hex')
    const ha1 = md5(`${this.config.username}:${realm}:${this.config.password ?? ''}`)
    const ha2 = md5(`POST:${uri}`)
    const response = qop ? md5(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${nonce}:${ha2}`)
    return `Digest username="${this.config.username}", realm="${realm}", nonce="${nonce}", uri="${uri}", algorithm=MD5, response="${response}"${qop ? `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"` : ''}`
  }
}

type Transfer = { txid: string; amount: number | string; confirmations?: number; height?: number; address: string; subaddr_index: { major: number; minor: number }; double_spend_seen?: boolean }

/** View-only wallet: one subaddress per invoice. */
export class MoneroScanner implements ChainScanner {
  readonly chain = 'monero'
  private readonly rpc: MoneroRpc

  constructor(readonly network: Network, private readonly config: MoneroConfig) {
    this.rpc = new MoneroRpc(config)
  }

  async createSubaddress(label: string): Promise<{ address: string; index: number }> {
    const result = await this.rpc.call<{ address: string; address_index: number }>('create_address', { account_index: this.config.accountIndex ?? 0, label })
    return { address: result.address, index: result.address_index }
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    const { height } = await this.rpc.call<{ height: number }>('get_height')
    const indices = targets.map(target => Number(target.extra.subaddressIndex)).filter(Number.isFinite)
    if (!indices.length) return { transfers: [], cursor, tip: BigInt(height), complete: true }
    const result = await this.rpc.call<{ in?: Transfer[]; pool?: Transfer[] }>('get_transfers', {
      in: true,
      pool: true,
      account_index: this.config.accountIndex ?? 0,
      subaddr_indices: indices,
    })
    const transfers: DetectedTransfer[] = []
    for (const transfer of [...(result.in ?? []), ...(result.pool ?? [])]) {
      if (transfer.double_spend_seen) continue
      const target = targets.find(candidate => Number(candidate.extra.subaddressIndex) === transfer.subaddr_index.minor)
      if (!target) continue
      transfers.push({
        optionId: target.optionId,
        asset: target.asset.code,
        txid: transfer.txid,
        outputIndex: 0,
        fromAddress: '',
        toAddress: target.address,
        amountAtomic: BigInt(transfer.amount),
        confirmations: transfer.confirmations ?? 0,
        blockNumber: transfer.height ? BigInt(transfer.height) : undefined,
        detectedBy: 'node',
      })
    }
    return { transfers, cursor, tip: BigInt(height), complete: true }
  }

  async health(): Promise<HealthResult> {
    try {
      const { value, ms } = await timed(() => this.rpc.call<{ height: number }>('get_height'))
      return { ok: true, tip: BigInt(value.height), latencyMs: ms }
    } catch (error) {
      return { ok: false, tip: null, latencyMs: 0, error: (error as Error).message }
    }
  }
}
