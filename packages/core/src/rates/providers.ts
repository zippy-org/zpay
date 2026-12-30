import { fetchJson } from '../chains/http'

/** USD price per crypto symbol from one source. */
export type CryptoQuotes = Record<string, number>
/** Units of fiat per 1 USD. */
export type FxQuotes = Record<string, number>

export type RateProvider = { id: string; name: string; crypto?: (symbols: string[]) => Promise<CryptoQuotes>; fx?: () => Promise<FxQuotes> }

const COINGECKO_IDS: Record<string, string> = {
  BTC: 'bitcoin', ETH: 'ethereum', LTC: 'litecoin', DOGE: 'dogecoin', BCH: 'bitcoin-cash', DASH: 'dash', ZEC: 'zcash',
  BNB: 'binancecoin', POL: 'polygon-ecosystem-token', AVAX: 'avalanche-2', TRX: 'tron', SOL: 'solana', TON: 'the-open-network',
  XRP: 'ripple', XLM: 'stellar', XMR: 'monero', USDT: 'tether', USDC: 'usd-coin', DAI: 'dai', PYUSD: 'paypal-usd',
  EURC: 'euro-coin', RLUSD: 'ripple-usd',
}

const KRAKEN_PAIRS: Record<string, string> = {
  BTC: 'XBTUSD', ETH: 'ETHUSD', LTC: 'LTCUSD', DOGE: 'XDGUSD', BCH: 'BCHUSD', DASH: 'DASHUSD', ZEC: 'ZECUSD', SOL: 'SOLUSD',
  XRP: 'XRPUSD', XLM: 'XLMUSD', XMR: 'XMRUSD', AVAX: 'AVAXUSD', TRX: 'TRXUSD', TON: 'TONUSD', POL: 'POLUSD', USDT: 'USDTUSD',
  USDC: 'USDCUSD', DAI: 'DAIUSD', PYUSD: 'PYUSDUSD', EURC: 'EURCUSD', RLUSD: 'RLUSDUSD',
}

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

export const coingecko: RateProvider = {
  id: 'coingecko',
  name: 'CoinGecko',
  async crypto(symbols) {
    const ids = symbols.map(symbol => COINGECKO_IDS[symbol]).filter(Boolean)
    const data = await fetchJson<Record<string, { usd?: number }>>(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=usd`, { retries: 1 })
    const out: CryptoQuotes = {}
    for (const symbol of symbols) {
      const price = data[COINGECKO_IDS[symbol] ?? '']?.usd
      if (positive(price)) out[symbol] = price
    }
    return out
  },
}

export const coinbase: RateProvider = {
  id: 'coinbase',
  name: 'Coinbase',
  async crypto(symbols) {
    const data = await fetchJson<{ data: { rates: Record<string, string> } }>('https://api.coinbase.com/v2/exchange-rates?currency=USD', { retries: 1 })
    const out: CryptoQuotes = {}
    for (const symbol of symbols) {
      const perUsd = Number(data.data.rates[symbol])
      if (positive(perUsd)) out[symbol] = 1 / perUsd
    }
    return out
  },
  async fx() {
    const data = await fetchJson<{ data: { rates: Record<string, string> } }>('https://api.coinbase.com/v2/exchange-rates?currency=USD', { retries: 1 })
    return Object.fromEntries(Object.entries(data.data.rates).map(([code, value]) => [code, Number(value)]).filter(([, value]) => positive(value)))
  },
}

export const kraken: RateProvider = {
  id: 'kraken',
  name: 'Kraken',
  async crypto(symbols) {
    const pairs = symbols.map(symbol => KRAKEN_PAIRS[symbol]).filter(Boolean)
    const data = await fetchJson<{ error: string[]; result: Record<string, { c: [string, string] }> }>(`https://api.kraken.com/0/public/Ticker?pair=${pairs.join(',')}`, { retries: 1 }).catch(
      // Kraken rejects the whole request if one pair is unknown: retry one by one
      async () => {
        const merged: Record<string, { c: [string, string] }> = {}
        for (const pair of pairs) {
          const single = await fetchJson<{ result?: Record<string, { c: [string, string] }> }>(`https://api.kraken.com/0/public/Ticker?pair=${pair}`, { retries: 0 }).catch(() => null)
          Object.assign(merged, single?.result ?? {})
        }
        return { error: [], result: merged }
      },
    )
    const out: CryptoQuotes = {}
    const entries = Object.entries(data.result ?? {})
    for (const symbol of symbols) {
      const pair = KRAKEN_PAIRS[symbol]
      if (!pair) continue
      const base = pair.replace(/USD$/, '')
      const match = entries.find(([key]) => key === pair || key === `X${base}ZUSD` || key.replace(/^X/, '').replace(/ZUSD$/, 'USD') === pair)
      const price = match ? Number(match[1].c[0]) : NaN
      if (positive(price)) out[symbol] = price
    }
    return out
  },
}

export const binance: RateProvider = {
  id: 'binance',
  name: 'Binance',
  async crypto(symbols) {
    const tickers = await fetchJson<Array<{ symbol: string; price: string }>>('https://api.binance.com/api/v3/ticker/price', { retries: 1 })
    const prices = new Map(tickers.map(ticker => [ticker.symbol, Number(ticker.price)]))
    // Binance quotes in USDT; convert with its own USDC/USDT book as a USD proxy
    const usdtUsd = 1 / (prices.get('USDCUSDT') ?? 1)
    const out: CryptoQuotes = {}
    for (const symbol of symbols) {
      if (symbol === 'USDT') {
        if (positive(usdtUsd)) out.USDT = usdtUsd
        continue
      }
      const price = prices.get(`${symbol}USDT`)
      if (positive(price)) out[symbol] = price * usdtUsd
    }
    return out
  },
}

export const frankfurter: RateProvider = {
  id: 'frankfurter',
  name: 'ECB (Frankfurter)',
  async fx() {
    const data = await fetchJson<{ rates: Record<string, number> }>('https://api.frankfurter.app/latest?from=USD', { retries: 1 })
    return { USD: 1, ...data.rates }
  },
}

export const RATE_PROVIDERS: RateProvider[] = [coingecko, coinbase, kraken, binance, frankfurter]

export const median = (values: number[]): number | null => {
  const sorted = values.filter(positive).sort((a, b) => a - b)
  if (!sorted.length) return null
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

/** Drop quotes deviating more than `maxDeviation` from the median (bad ticks, depegged books). */
export const robustMedian = (values: number[], maxDeviation = 0.05): number | null => {
  const center = median(values)
  if (center === null) return null
  return median(values.filter(value => Math.abs(value - center) / center <= maxDeviation))
}
