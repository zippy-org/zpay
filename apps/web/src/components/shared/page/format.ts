const CURRENCY_FORMATTERS = new Map<string, Intl.NumberFormat>()

/** "€2,100.00" — Stripe shows the symbol amount, then the ISO code muted. */
const CRYPTO = new Set(['BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'LTC', 'TRX', 'XMR', 'TON', 'BNB', 'DAI'])

export const formatMoney = (
  amount: number | string | null | undefined,
  currency = 'USD',
  options: { compact?: boolean } = {},
): string => {
  const value = Number(amount ?? 0)
  const code = (currency || 'USD').toUpperCase()
  if (CRYPTO.has(code)) return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(value)} ${code}`
  const key = `${code}-${options.compact ? 'c' : 'f'}`
  let formatter = CURRENCY_FORMATTERS.get(key)
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: code,
        notation: options.compact ? 'compact' : 'standard',
        maximumFractionDigits: options.compact ? 1 : 2,
        minimumFractionDigits: options.compact ? 0 : 2,
      })
    } catch {
      formatter = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    }
    CURRENCY_FORMATTERS.set(key, formatter)
  }
  return formatter.format(value)
}

export const formatNumber = (value: number | null | undefined): string =>
  new Intl.NumberFormat('en-US').format(Number(value ?? 0))

export const formatPercent = (
  value: number | null | undefined,
  fractionDigits = 1,
): string => `${Number(value ?? 0).toFixed(fractionDigits)}%`

/** "Oct 14, 2026, 3:31 AM" */
export const formatDateTime = (value: Date | string | null | undefined) => {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** "Oct 14, 2026" */
export const formatDate = (value: Date | string | null | undefined) => {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/** "Oct 14, 3:31 AM" (current year implied) */
export const formatShortDateTime = (value: Date | string | null | undefined) => {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** Unix seconds (API objects) → Date */
export const fromUnix = (value: number | null | undefined) => (value ? new Date(value * 1000) : null)

/** "3 min ago" */
export const formatRelative = (value: Date | string | number | null | undefined) => {
  if (!value) return '—'
  const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const seconds = Math.round((Date.now() - date.getTime()) / 1000)
  const abs = Math.abs(seconds)
  // [size of the unit in seconds, unit, use it below this many seconds]
  const units: Array<[number, Intl.RelativeTimeFormatUnit, number]> = [
    [1, 'second', 60],
    [60, 'minute', 3600],
    [3600, 'hour', 86400],
    [86400, 'day', 604800],
    [604800, 'week', 2629800],
    [2629800, 'month', 31557600],
    [31557600, 'year', Infinity],
  ]
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  const [size, unit] = units.find(([, , below]) => abs < below)!
  return formatter.format(-Math.round(seconds / size), unit)
}

/** Long crypto strings: "0x1234…abcd" */
export const shorten = (value: string | null | undefined, head = 8, tail = 6) => {
  if (!value) return '—'
  return value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`
}
