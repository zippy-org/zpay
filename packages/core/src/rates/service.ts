import { db } from '@zpay/db'
import { ASSETS } from '../assets'
import { invalid } from '../lib/errors'
import { Decimal, dec } from '../lib/money'
import { RATE_PROVIDERS, robustMedian, type RateProvider } from './providers'

export const RATE_SYMBOLS = [...new Set(ASSETS.map(asset => asset.rateSymbol))]
/** quotes older than this are refused (except pegged stablecoins) */
export const RATE_MAX_AGE_MS = 30 * 60_000

export type RefreshReport = { updated: number; sources: Record<string, string>; errors: Record<string, string> }

/** Fetches every provider, aggregates with a robust median and stores `SYM/USD` and `USD/FIAT` rows. */
export const refreshRates = async (providers: RateProvider[] = RATE_PROVIDERS): Promise<RefreshReport> => {
  const crypto: Record<string, Array<{ source: string; value: number }>> = {}
  const fx: Record<string, Array<{ source: string; value: number }>> = {}
  const errors: Record<string, string> = {}
  const sources: Record<string, string> = {}
  await Promise.all(
    providers.map(async provider => {
      try {
        if (provider.crypto) {
          const quotes = await provider.crypto(RATE_SYMBOLS)
          for (const [symbol, value] of Object.entries(quotes)) (crypto[symbol] ??= []).push({ source: provider.id, value })
          sources[provider.id] = `${Object.keys(quotes).length} crypto`
        }
        if (provider.fx) {
          const quotes = await provider.fx()
          for (const [code, value] of Object.entries(quotes)) (fx[code] ??= []).push({ source: provider.id, value })
          sources[provider.id] = `${sources[provider.id] ? `${sources[provider.id]}, ` : ''}${Object.keys(quotes).length} fx`
        }
      } catch (error) {
        errors[provider.id] = (error as Error).message.slice(0, 200)
      }
    }),
  )
  let updated = 0
  const upsert = async (id: string, values: Array<{ source: string; value: number }>) => {
    const rate = robustMedian(values.map(entry => entry.value))
    if (rate === null) return
    const detail = Object.fromEntries(values.map(entry => [entry.source, entry.value]))
    await db.rate.upsert({ where: { id }, create: { id, rate: new Decimal(rate.toPrecision(15)), sources: detail }, update: { rate: new Decimal(rate.toPrecision(15)), sources: detail } })
    updated++
  }
  for (const [symbol, values] of Object.entries(crypto)) await upsert(`${symbol}/USD`, values)
  for (const [code, values] of Object.entries(fx)) if (/^[A-Z]{3}$/.test(code) && !RATE_SYMBOLS.includes(code)) await upsert(`USD/${code}`, values)
  return { updated, sources, errors }
}

export type RateConfig = {
  /** merchant margin added to what the customer pays, in percent (SHKeeper fee policy) */
  spreadPercent?: number
  /** manual price per crypto symbol in the store's currency */
  manual?: Record<string, string>
}

type RateRow = { rate: Decimal; updatedAt: Date }

const loadRows = async (ids: string[]): Promise<Map<string, RateRow>> => {
  const rows = await db.rate.findMany({ where: { id: { in: ids } } })
  return new Map(rows.map(row => [row.id, { rate: dec(row.rate), updatedAt: row.updatedAt }]))
}

const fresh = (row: RateRow | undefined) => row && Date.now() - row.updatedAt.getTime() <= RATE_MAX_AGE_MS

/** USD → fiat units, 1 for USD. */
export const fxRate = async (fiat: string): Promise<Decimal> => {
  const code = fiat.toUpperCase()
  if (code === 'USD') return new Decimal(1)
  const row = (await loadRows([`USD/${code}`])).get(`USD/${code}`)
  if (!row) throw invalid('rate_unavailable', `No exchange rate available for ${code}`)
  return row.rate
}

/**
 * Price of one unit of `symbol` expressed in `fiat`, before spread.
 * Pegged stablecoins fall back to their peg when markets are unreachable.
 */
export const spotPrice = async (symbol: string, fiat: string, peg?: 'USD' | 'EUR'): Promise<Decimal> => {
  const code = fiat.toUpperCase()
  if (symbol === code) return new Decimal(1)
  const rows = await loadRows([`${symbol}/USD`, `USD/${code}`, 'USD/EUR'])
  const usdToFiat = code === 'USD' ? new Decimal(1) : rows.get(`USD/${code}`)?.rate
  if (!usdToFiat) throw invalid('rate_unavailable', `No exchange rate available for ${code}`)
  const cryptoRow = rows.get(`${symbol}/USD`)
  if (fresh(cryptoRow)) return cryptoRow!.rate.mul(usdToFiat)
  if (peg === 'USD') return usdToFiat
  if (peg === 'EUR') {
    const usdToEur = rows.get('USD/EUR')?.rate
    if (usdToEur) return usdToFiat.div(usdToEur)
  }
  throw invalid('rate_unavailable', `The ${symbol} price is temporarily unavailable. Try another currency.`)
}

/** Effective quote rate (fiat per crypto unit) after the store's manual rates and spread. */
export const quoteRate = async (symbol: string, fiat: string, config: RateConfig = {}, peg?: 'USD' | 'EUR'): Promise<Decimal> => {
  const manual = config.manual?.[symbol]
  const base = manual ? dec(manual) : await spotPrice(symbol, fiat, peg)
  const spread = config.spreadPercent ?? 0
  // The customer pays more crypto when the merchant adds a spread: divide the price.
  return spread > 0 ? base.div(new Decimal(1).add(new Decimal(spread).div(100))) : base
}

export const listRates = async () => db.rate.findMany({ orderBy: { id: 'asc' } })
