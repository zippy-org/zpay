import type { Network } from '../../assets'
import { fetchJson, timed } from '../http'
import type { ChainScanner, DetectedTransfer, HealthResult, ScanResult, WatchTarget } from '../types'

export type LightningConfig =
  | { implementation: 'lnd'; url: string; macaroon: string }
  | { implementation: 'cln'; url: string; rune: string }
  | { implementation: 'lnbits'; url: string; apiKey: string }

export type LightningInvoice = { bolt11: string; paymentHash: string; expiresAt: Date }
type InvoiceState = { settled: boolean; amountMsat: bigint; settledAt?: Date }

const base64ToHex = (value: string) => Buffer.from(value, 'base64').toString('hex')

/** Thin client over LND REST, Core Lightning (clnrest) and LNbits. */
export class LightningNode {
  constructor(private readonly config: LightningConfig) {}

  private url(path: string) {
    return `${this.config.url.replace(/\/+$/, '')}${path}`
  }

  private get headers(): Record<string, string> {
    switch (this.config.implementation) {
      case 'lnd':
        return { 'Grpc-Metadata-macaroon': this.config.macaroon }
      case 'cln':
        return { Rune: this.config.rune }
      case 'lnbits':
        return { 'X-Api-Key': this.config.apiKey }
    }
  }

  async createInvoice(amountSats: bigint, description: string, expirySeconds: number, label: string): Promise<LightningInvoice> {
    const expiresAt = new Date(Date.now() + expirySeconds * 1000)
    switch (this.config.implementation) {
      case 'lnd': {
        const result = await fetchJson<{ r_hash: string; payment_request: string }>(this.url('/v1/invoices'), {
          body: { value_msat: (amountSats * 1000n).toString(), memo: description, expiry: String(expirySeconds) },
          headers: this.headers,
        })
        return { bolt11: result.payment_request, paymentHash: base64ToHex(result.r_hash), expiresAt }
      }
      case 'cln': {
        const result = await fetchJson<{ bolt11: string; payment_hash: string }>(this.url('/v1/invoice'), {
          body: { amount_msat: Number(amountSats * 1000n), label, description, expiry: expirySeconds },
          headers: this.headers,
        })
        return { bolt11: result.bolt11, paymentHash: result.payment_hash, expiresAt }
      }
      case 'lnbits': {
        const result = await fetchJson<{ payment_hash: string; payment_request?: string; bolt11?: string }>(this.url('/api/v1/payments'), {
          body: { out: false, amount: Number(amountSats), memo: description, expiry: expirySeconds },
          headers: this.headers,
        })
        return { bolt11: result.bolt11 ?? result.payment_request ?? '', paymentHash: result.payment_hash, expiresAt }
      }
    }
  }

  async invoiceState(paymentHash: string): Promise<InvoiceState> {
    switch (this.config.implementation) {
      case 'lnd': {
        const result = await fetchJson<{ state: string; amt_paid_msat?: string; settle_date?: string }>(this.url(`/v1/invoice/${paymentHash}`), { headers: this.headers })
        return {
          settled: result.state === 'SETTLED',
          amountMsat: BigInt(result.amt_paid_msat ?? '0'),
          settledAt: result.settle_date && result.settle_date !== '0' ? new Date(Number(result.settle_date) * 1000) : undefined,
        }
      }
      case 'cln': {
        const result = await fetchJson<{ invoices: Array<{ status: string; amount_received_msat?: number; paid_at?: number }> }>(this.url('/v1/listinvoices'), {
          body: { payment_hash: paymentHash },
          headers: this.headers,
        })
        const invoice = result.invoices[0]
        return {
          settled: invoice?.status === 'paid',
          amountMsat: BigInt(invoice?.amount_received_msat ?? 0),
          settledAt: invoice?.paid_at ? new Date(invoice.paid_at * 1000) : undefined,
        }
      }
      case 'lnbits': {
        const result = await fetchJson<{ paid: boolean; details?: { amount?: number } }>(this.url(`/api/v1/payments/${paymentHash}`), { headers: this.headers })
        return { settled: result.paid, amountMsat: BigInt(Math.abs(result.details?.amount ?? 0)) }
      }
    }
  }

  async info(): Promise<{ alias: string; blockHeight: number | null }> {
    switch (this.config.implementation) {
      case 'lnd': {
        const info = await fetchJson<{ alias: string; block_height: number }>(this.url('/v1/getinfo'), { headers: this.headers })
        return { alias: info.alias, blockHeight: info.block_height }
      }
      case 'cln': {
        const info = await fetchJson<{ alias: string; blockheight: number }>(this.url('/v1/getinfo'), { body: {}, headers: this.headers })
        return { alias: info.alias, blockHeight: info.blockheight }
      }
      case 'lnbits': {
        const wallet = await fetchJson<{ name: string }>(this.url('/api/v1/wallet'), { headers: this.headers })
        return { alias: wallet.name, blockHeight: null }
      }
    }
  }
}

export class LightningScanner implements ChainScanner {
  readonly chain = 'lightning'
  private readonly node: LightningNode

  constructor(readonly network: Network, config: LightningConfig) {
    this.node = new LightningNode(config)
  }

  async scan({ targets, cursor }: { targets: WatchTarget[]; cursor: Record<string, unknown> }): Promise<ScanResult> {
    const transfers: DetectedTransfer[] = []
    for (const target of targets) {
      const paymentHash = String(target.extra.paymentHash ?? target.memo)
      if (!paymentHash) continue
      const state = await this.node.invoiceState(paymentHash)
      if (!state.settled) continue
      transfers.push({
        optionId: target.optionId,
        asset: target.asset.code,
        txid: paymentHash,
        outputIndex: 0,
        fromAddress: '',
        toAddress: target.address,
        amountAtomic: state.amountMsat / 1000n,
        confirmations: 1,
        detectedBy: 'node',
      })
    }
    return { transfers, cursor, tip: null, complete: true }
  }

  async health(): Promise<HealthResult> {
    try {
      const { value, ms } = await timed(() => this.node.info())
      return { ok: true, tip: value.blockHeight === null ? null : BigInt(value.blockHeight), latencyMs: ms }
    } catch (error) {
      return { ok: false, tip: null, latencyMs: 0, error: (error as Error).message }
    }
  }
}
