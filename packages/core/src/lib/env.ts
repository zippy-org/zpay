/** Runtime configuration, read lazily so tests can override process.env. */
export const env = {
  get publicUrl(): string {
    return (process.env.ZPAY_PUBLIC_URL ?? 'http://localhost:3000').replace(/\/+$/, '')
  },
  get smtpUrl(): string {
    return process.env.SMTP_URL ?? ''
  },
  get smtpFrom(): string {
    return process.env.SMTP_FROM ?? 'ZPay <no-reply@localhost>'
  },
  get webhookAllowPrivate(): boolean {
    return process.env.WEBHOOK_ALLOW_PRIVATE === '1'
  },
  get tronGridApiKey(): string {
    return process.env.TRONGRID_API_KEY ?? ''
  },
  get isProduction(): boolean {
    return process.env.NODE_ENV === 'production'
  },
  rpcOverride(chain: string, network: string): string | undefined {
    const key = `RPC_${chain.toUpperCase().replace(/-/g, '_')}_${network.toUpperCase()}`
    return process.env[key] || undefined
  },
}
