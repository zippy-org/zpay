import type { CheckoutStatus, PublicAsset, SessionView, ThemeConfig, ThemeTemplate } from './model'

export type PreviewState = 'select' | 'pay' | 'confirming' | 'paid' | 'expired'

export type PreviewInput = {
  store: { name: string; logoUrl?: string; iconUrl?: string; brandColor?: string; supportEmail?: string; termsUrl?: string; privacyUrl?: string; websiteUrl?: string }
  theme: { template: ThemeTemplate; config: ThemeConfig }
  currency: string
  lines: Array<{ name: string; description?: string; image?: string; unitAmount: string | null; quantity?: number; adjustable?: boolean; recurring?: { interval: string; intervalCount: number; trialDays: number } | null; customAmount?: boolean }>
  collect?: Partial<{ name: boolean; phone: boolean; address: 'none' | 'billing' | 'shipping'; terms: boolean }>
  allowPromotionCodes?: boolean
  assets?: PublicAsset[]
  state?: PreviewState
  livemode?: boolean
  locale?: string
}

export const SAMPLE_ASSETS: PublicAsset[] = [
  { code: 'USDT_TRON', symbol: 'USDT', name: 'Tether USD', chain: 'tron', chainName: 'Tron', network: 'mainnet', decimals: 6, color: '#26a17b', native: false, walletKind: 'xpub', family: 'tron', evmChainId: null, contract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' },
  { code: 'USDT_ETHEREUM', symbol: 'USDT', name: 'Tether USD', chain: 'ethereum', chainName: 'Ethereum', network: 'mainnet', decimals: 6, color: '#26a17b', native: false, walletKind: 'smartsweep', family: 'evm', evmChainId: 1, contract: '0xdAC17F958D2ee523a2206206994597C13D831ec7' },
  { code: 'USDC_BASE', symbol: 'USDC', name: 'USD Coin', chain: 'base', chainName: 'Base', network: 'mainnet', decimals: 6, color: '#2775ca', native: false, walletKind: 'smartsweep', family: 'evm', evmChainId: 8453, contract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' },
  { code: 'USDC_SOLANA', symbol: 'USDC', name: 'USD Coin', chain: 'solana', chainName: 'Solana', network: 'mainnet', decimals: 6, color: '#2775ca', native: false, walletKind: 'memo', family: 'solana', evmChainId: null, contract: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' },
  { code: 'BTC', symbol: 'BTC', name: 'Bitcoin', chain: 'bitcoin', chainName: 'Bitcoin', network: 'mainnet', decimals: 8, color: '#f7931a', native: true, walletKind: 'xpub', family: 'utxo', evmChainId: null, contract: null },
  { code: 'BTC_LIGHTNING', symbol: 'BTC', name: 'Bitcoin (Lightning)', chain: 'lightning', chainName: 'Lightning Network', network: 'mainnet', decimals: 8, color: '#792ee5', native: true, walletKind: 'lightning', family: 'lightning', evmChainId: null, contract: null },
  { code: 'ETH', symbol: 'ETH', name: 'Ether', chain: 'ethereum', chainName: 'Ethereum', network: 'mainnet', decimals: 18, color: '#627eea', native: true, walletKind: 'smartsweep', family: 'evm', evmChainId: 1, contract: null },
  { code: 'SOL', symbol: 'SOL', name: 'Solana', chain: 'solana', chainName: 'Solana', network: 'mainnet', decimals: 9, color: '#9945ff', native: true, walletKind: 'memo', family: 'solana', evmChainId: null, contract: null },
]

const now = () => Math.floor(Date.now() / 1000)

/** A fully-formed session view with fake data: lets editors render real templates offline. */
export const buildPreviewView = (input: PreviewInput): { view: SessionView; status: CheckoutStatus } => {
  const lines = input.lines.length ? input.lines : [{ name: 'Sample product', unitAmount: '49.00' }]
  const items = lines.map((line, index) => {
    const quantity = line.quantity ?? 1
    const unit = line.customAmount ? null : (line.unitAmount ?? '0')
    return {
      id: `li_preview_${index}`,
      priceId: null,
      productId: null,
      name: line.name || 'Untitled product',
      description: line.description ?? '',
      image: line.image ?? '',
      unitAmount: unit,
      customAmount: line.customAmount ? { minimum: '1' } : null,
      quantity,
      adjustableQuantity: line.adjustable ? { enabled: true, minimum: 1, maximum: 10 } : null,
      recurring: line.recurring ?? null,
      amount: unit ? (Number(unit) * quantity).toFixed(2) : '0',
    }
  })
  const total = items.reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2)
  const state = input.state ?? 'select'
  const asset = (input.assets ?? SAMPLE_ASSETS)[0] ?? SAMPLE_ASSETS[0]!
  const invoiceStatus = state === 'paid' ? 'paid' : state === 'confirming' ? 'processing' : state === 'expired' ? 'expired' : 'open'
  const option = {
    id: 'quote_preview',
    object: 'payment_option' as const,
    asset: asset.code,
    chain: asset.chain,
    network: asset.network,
    address: asset.family === 'evm' ? '0x7a3F2b8c9D4e5F6a1B2c3D4e5F6a7B8c9D0e1F2a' : asset.family === 'tron' ? 'TDigtgyQHQyBEja9YHS3hA1isuMf3gUa4S' : 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',
    memo: null,
    payment_uri: 'TDigtgyQHQyBEja9YHS3hA1isuMf3gUa4S',
    amount: (Number(total) * 1.0014).toFixed(asset.decimals > 6 ? 8 : 6),
    amount_atomic: '0',
    amount_fiat: total,
    rate: '1',
    expires_at: now() + 14 * 60 + 32,
    active: true,
    created: now(),
  }
  const payment = {
    id: 'pay_preview',
    object: 'payment' as const,
    livemode: true,
    invoice: 'inv_preview',
    asset: asset.code,
    chain: asset.chain,
    network: asset.network,
    txid: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    output_index: 0,
    from: null,
    to: option.address,
    amount: option.amount,
    amount_atomic: '0',
    amount_fiat: total,
    rate: '1',
    confirmations: state === 'paid' ? 19 : 7,
    required_confirmations: 19,
    status: state === 'paid' ? 'confirmed' : 'pending',
    detected_by: 'scan',
    simulated: false,
    wrong_network: false,
    explorer_url: null,
    block_number: null,
    detected_at: now(),
    confirmed_at: null,
  }
  const invoice = ['pay', 'confirming', 'paid', 'expired'].includes(state)
    ? ({
        id: 'inv_preview',
        object: 'invoice',
        livemode: input.livemode ?? true,
        number: '000042',
        status: invoiceStatus,
        exception: 'none',
        kind: 'standard',
        billing_reason: 'checkout',
        currency: input.currency,
        amount: total,
        amount_paid: state === 'confirming' || state === 'paid' ? total : '0',
        amount_confirmed: state === 'paid' ? total : '0',
        amount_from_balance: '0',
        amount_remaining: state === 'confirming' || state === 'paid' ? '0' : total,
        description: items[0]!.name,
        order_id: null,
        line_items: [],
        metadata: undefined,
        customer: null,
        customer_email: 'jane@example.com',
        subscription: null,
        checkout_session: 'cs_preview',
        allowed_assets: [],
        payment_tolerance_bps: 50,
        redirect_url: null,
        locale: input.locale ?? 'auto',
        theme: null,
        hosted_url: '#',
        expires_at: now() + 3600,
        monitoring_until: now() + 86400,
        paid_at: state === 'paid' ? now() : null,
        canceled_at: null,
        marked_reason: null,
        created: now(),
        payment_options: state === 'pay' ? [option] : [],
        payments: state === 'confirming' || state === 'paid' ? [payment] : [],
      } as unknown as SessionView['invoice'])
    : null
  const view = {
    kind: 'session',
    livemode: input.livemode ?? true,
    store: { id: 'acct_preview', name: input.store.name || 'Your business', logoUrl: input.store.logoUrl ?? '', iconUrl: input.store.iconUrl ?? '', brandColor: input.store.brandColor ?? '#8544FA', supportEmail: input.store.supportEmail ?? '', supportUrl: '', websiteUrl: input.store.websiteUrl ?? '', termsUrl: input.store.termsUrl ?? '', privacyUrl: input.store.privacyUrl ?? '' },
    theme: input.theme,
    assets: input.assets?.length ? input.assets : SAMPLE_ASSETS,
    settings: { showPoweredBy: true, requireEmail: true, rateLockMinutes: 15 },
    session: {
      id: 'cs_preview',
      object: 'checkout.session',
      livemode: input.livemode ?? true,
      url: '#',
      status: state === 'paid' ? 'complete' : 'open',
      mode: items.some(item => item.recurring) ? 'subscription' : 'payment',
      currency: input.currency,
      line_items: items,
      amount_subtotal: total,
      amount_discount: '0',
      amount_total: total,
      customer: null,
      customer_email: state === 'select' ? '' : 'jane@example.com',
      customer_details: {},
      success_url: null,
      cancel_url: null,
      payment_link: null,
      invoice: invoice ? 'inv_preview' : null,
      subscription: null,
      allow_promotion_codes: input.allowPromotionCodes ?? false,
      allowed_assets: [],
      theme: null,
      locale: input.locale ?? 'auto',
      client_reference_id: null,
      metadata: undefined,
      expires_at: now() + 86400,
      completed_at: null,
      created: now(),
      collect: { email: true, name: input.collect?.name ?? false, phone: input.collect?.phone ?? false, address: input.collect?.address ?? 'none', terms: input.collect?.terms ?? false, customFields: [] },
      promotion_code: null,
      after_completion: { type: 'hosted' },
    },
    invoice,
  } as unknown as SessionView
  return { view, status: state === 'select' ? 'select' : (state as CheckoutStatus) }
}
