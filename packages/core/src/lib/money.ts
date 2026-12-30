import Decimal from 'decimal.js'

Decimal.set({ precision: 60, rounding: Decimal.ROUND_HALF_UP })

export { Decimal }
export type DecimalLike = Decimal | string | number | { toString(): string }

export const dec = (value: DecimalLike | null | undefined): Decimal =>
  value === null || value === undefined ? new Decimal(0) : new Decimal(value.toString())

const pow10 = (decimals: number): bigint => 10n ** BigInt(decimals)

/** "1.5" BTC → 150000000n (truncates beyond `decimals`, never rounds up). */
export const toAtomic = (amount: DecimalLike, decimals: number): bigint => {
  const value = dec(amount)
  if (value.isNegative()) throw new Error('Negative amounts are not allowed')
  const scaled = value.mul(new Decimal(10).pow(decimals)).toDecimalPlaces(0, Decimal.ROUND_DOWN)
  return BigInt(scaled.toFixed(0))
}

/** Same as toAtomic but rounds up: used for amounts a customer must pay. */
export const toAtomicCeil = (amount: DecimalLike, decimals: number): bigint => {
  const value = dec(amount)
  const scaled = value.mul(new Decimal(10).pow(decimals)).toDecimalPlaces(0, Decimal.ROUND_UP)
  return BigInt(scaled.toFixed(0))
}

/** 150000000n, 8 → "1.5" (no trailing zeros). */
export const fromAtomic = (atomic: bigint | string | DecimalLike, decimals: number): string => {
  const raw = typeof atomic === 'bigint' ? atomic : BigInt(dec(atomic).toFixed(0))
  const negative = raw < 0n
  const abs = negative ? -raw : raw
  const base = pow10(decimals)
  const whole = abs / base
  const fraction = (abs % base).toString().padStart(decimals, '0').replace(/0+$/, '')
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`
}

export const atomic = (value: DecimalLike | bigint): bigint =>
  typeof value === 'bigint' ? value : BigInt(dec(value).toFixed(0))

/** Fiat rounding to the currency's minor unit. */
export const roundFiat = (amount: DecimalLike, currency: string): Decimal =>
  dec(amount).toDecimalPlaces(fiatDecimals(currency), Decimal.ROUND_HALF_UP)

const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'HUF', 'XOF', 'XAF', 'IDR', 'UGX', 'PYG', 'RWF'])
const THREE_DECIMAL = new Set(['BHD', 'KWD', 'OMR', 'JOD', 'TND'])

export const fiatDecimals = (currency: string): number => {
  const code = currency.toUpperCase()
  if (ZERO_DECIMAL.has(code)) return 0
  if (THREE_DECIMAL.has(code)) return 3
  return 2
}

/** Decimal string with exactly the currency's minor digits ("49.90"). */
export const formatFiatAmount = (amount: DecimalLike, currency: string): string =>
  roundFiat(amount, currency).toFixed(fiatDecimals(currency))

export const SUPPORTED_FIAT = [
  'USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'NZD', 'JPY', 'CNY', 'HKD', 'SGD', 'SEK', 'NOK', 'DKK',
  'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'TRY', 'ILS', 'INR', 'IDR', 'KRW', 'MXN', 'BRL', 'ZAR', 'THB',
  'PHP', 'MYR', 'ISK', 'AED', 'SAR', 'NGN', 'ARS', 'COP', 'CLP', 'UAH', 'XOF', 'MAD', 'VND',
] as const
export type FiatCurrency = (typeof SUPPORTED_FIAT)[number]

export const isFiat = (code: string): boolean => (SUPPORTED_FIAT as readonly string[]).includes(code.toUpperCase())
