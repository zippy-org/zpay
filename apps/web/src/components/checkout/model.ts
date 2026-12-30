import type { CSSProperties } from 'react'
import type { RouterOutputs } from '@/lib/trpc'

export type SessionView = RouterOutputs['public']['session']
export type InvoiceView = RouterOutputs['public']['invoice']
export type CheckoutView = SessionView | InvoiceView
export type PublicInvoice = NonNullable<SessionView['invoice']>
export type PublicAsset = SessionView['assets'][number]
export type PaymentOption = NonNullable<PublicInvoice['payment_options']>[number]
export type PublicPayment = NonNullable<PublicInvoice['payments']>[number]
export type ThemeConfig = SessionView['theme']['config']
export type ThemeTemplate = SessionView['theme']['template']

export type CheckoutLine = {
  id: string
  name: string
  description: string
  image: string
  quantity: number
  unitAmount: string | null
  amount: string
  adjustable: { minimum: number; maximum: number } | null
  customAmount: { minimum?: string; maximum?: string; preset?: string } | null
  recurring: { interval: string; intervalCount: number; trialDays: number } | null
}

export type CollectConfig = {
  email: boolean
  name: boolean
  phone: boolean
  address: 'none' | 'billing' | 'shipping'
  terms: boolean
  customFields: Array<{ key: string; label: string; type: 'text' | 'number' | 'dropdown'; required: boolean; options: string[] }>
}

export type CheckoutStatus = 'details' | 'select' | 'pay' | 'confirming' | 'paid' | 'expired' | 'canceled' | 'invalid' | 'unavailable'

export const mergeCollect = (view: CheckoutView): CollectConfig => {
  const fields = view.theme.config.fields
  const sessionCollect = view.kind === 'session' ? (view.session.collect as Partial<CollectConfig>) : {}
  return {
    email: true,
    name: Boolean(sessionCollect.name || fields.collectName),
    phone: Boolean(sessionCollect.phone || fields.collectPhone),
    address: sessionCollect.address && sessionCollect.address !== 'none' ? sessionCollect.address : fields.collectAddress,
    terms: Boolean(sessionCollect.terms || fields.requireTerms),
    customFields: [...(sessionCollect.customFields ?? []), ...fields.customFields],
  }
}

export const linesOf = (view: CheckoutView): CheckoutLine[] => {
  if (view.kind === 'session') {
    return (view.session.line_items as Array<Record<string, unknown>>).map(line => ({
      id: String(line.id),
      name: String(line.name),
      description: String(line.description ?? ''),
      image: String(line.image ?? ''),
      quantity: Number(line.quantity ?? 1),
      unitAmount: (line.unitAmount as string | null) ?? null,
      amount: String(line.amount ?? '0'),
      adjustable: (line.adjustableQuantity as { enabled: boolean; minimum: number; maximum: number } | null)?.enabled ? (line.adjustableQuantity as { minimum: number; maximum: number }) : null,
      customAmount: (line.customAmount as CheckoutLine['customAmount']) ?? null,
      recurring: (line.recurring as CheckoutLine['recurring']) ?? null,
    }))
  }
  const items = (view.invoice.line_items as Array<Record<string, unknown>>) ?? []
  if (items.length) {
    return items.map((line, index) => ({
      id: `li_${index}`,
      name: String(line.name),
      description: String(line.description ?? ''),
      image: String(line.image ?? ''),
      quantity: Number(line.quantity ?? 1),
      unitAmount: String(line.unitAmount ?? line.amount),
      amount: String(line.amount),
      adjustable: null,
      customAmount: null,
      recurring: null,
    }))
  }
  return [{ id: 'li_invoice', name: view.invoice.description ?? `Invoice ${view.invoice.number}`, description: view.invoice.order_id ? `Order ${view.invoice.order_id}` : '', image: '', quantity: 1, unitAmount: view.invoice.amount, amount: view.invoice.amount ?? '0', adjustable: null, customAmount: null, recurring: null }]
}

export const invoiceOf = (view: CheckoutView): PublicInvoice | null => (view.kind === 'session' ? view.invoice : view.invoice)

export const statusOf = (view: CheckoutView): CheckoutStatus => {
  const invoice = invoiceOf(view)
  if (view.kind === 'session') {
    if (view.session.status === 'complete') return 'paid'
    if (view.session.status === 'expired' && !invoice) return 'unavailable'
  }
  if (!invoice) return 'details'
  switch (invoice.status) {
    case 'paid':
      return 'paid'
    case 'processing':
      return 'confirming'
    case 'expired':
      return 'expired'
    case 'canceled':
      return 'canceled'
    case 'invalid':
      return 'invalid'
    default:
      return (invoice.payment_options ?? []).some(option => option.active) ? 'pay' : 'select'
  }
}

// ───────── Theme → CSS variables ─────────

const hexToRgb = (hex: string): [number, number, number] => {
  const value = hex.replace('#', '')
  return [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16)) as [number, number, number]
}

export const isDark = (hex: string) => {
  const [r, g, b] = hexToRgb(hex).map(channel => {
    const value = channel / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4
}

const FONTS: Record<string, string> = {
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Ubuntu, sans-serif",
  inter: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  jakarta: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
  roboto: "'Roboto', -apple-system, BlinkMacSystemFont, sans-serif",
  serif: "'Lora', Georgia, 'Times New Roman', serif",
  mono: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
}
export const FONT_IMPORTS: Record<string, string> = {
  inter: 'Inter:wght@400;500;600;700',
  roboto: 'Roboto:wght@400;500;700',
  serif: 'Lora:wght@400;500;600;700',
  mono: 'IBM+Plex+Mono:wght@400;500;600',
}
const RADII = { none: '0px', small: '4px', medium: '8px', large: '14px' }
/** Multiplier applied to the native radii of the Stripe/Shopify templates. */
const RADIUS_SCALE = { none: '0', small: '0.6', medium: '1', large: '1.75' }

export type ThemeVars = CSSProperties & Record<`--${string}`, string>

/** Variables consumed by the crypto payment panel and the templates. */
export const themeVars = (config: ThemeConfig, prefersDark = false): ThemeVars => {
  const dark = config.appearance === 'dark' || (config.appearance === 'auto' && prefersDark)
  const accent = config.colors.accent
  const background = config.colors.background
  const panelDark = isDark(background)
  return {
    '--accent': accent,
    '--accent-text': isDark(accent) ? config.colors.buttonText : '#1a1a1a',
    '--zp-accent': accent,
    '--zp-accent-text': isDark(accent) ? config.colors.buttonText : '#1a1a1a',
    '--zp-accent-soft': `${accent}1f`,
    '--zp-radius': RADII[config.radius],
    '--zp-r-scale': RADIUS_SCALE[config.radius],
    '--zp-font': FONTS[config.font] ?? FONTS.system!,
    '--zp-bg': dark ? '#0f1115' : '#ffffff',
    '--zp-surface': dark ? '#181b21' : '#ffffff',
    '--zp-subtle': dark ? '#20242c' : '#f6f8fa',
    '--zp-text': dark ? '#f2f4f7' : '#1a1a1a',
    '--zp-muted': dark ? '#a3acba' : '#6a7383',
    '--zp-border': dark ? '#2c313b' : '#e3e8ee',
    '--zp-input-bg': dark ? '#11141a' : '#ffffff',
    '--zp-page-bg': background,
    '--zp-page-text': panelDark ? 'rgba(255,255,255,0.92)' : 'rgba(26,26,26,0.9)',
    '--zp-page-muted': panelDark ? 'rgba(255,255,255,0.62)' : 'rgba(26,26,26,0.62)',
    '--zp-success': '#1a7f37',
    '--zp-warning': '#9a5b00',
    '--zp-danger': '#c0123c',
    colorScheme: dark ? 'dark' : 'light',
  }
}

export const formatFiat = (amount: string | number | null | undefined, currency: string, locale: string) => {
  const value = Number(amount ?? 0)
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: ['JPY', 'KRW'].includes(currency) ? 0 : 2 }).format(value)
  } catch {
    return `${value.toFixed(8).replace(/\.?0+$/, '')} ${currency}`
  }
}

export const MEMO_FAMILIES = new Set(['xrp', 'ton', 'stellar'])
