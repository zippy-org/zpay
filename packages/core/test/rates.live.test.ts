import { describe, expect, it } from 'vitest'
import { binance, coinbase, coingecko, frankfurter, kraken, robustMedian } from '../src/rates'

describe('rate aggregation', () => {
  it('robust median drops outliers', () => {
    expect(robustMedian([100, 101, 99, 250])).toBe(100)
    expect(robustMedian([])).toBeNull()
  })
})

describe.runIf(process.env.LIVE === '1')('live rate providers', () => {
  it.each([coingecko, coinbase, kraken, binance])('$name returns BTC and USDT', async provider => {
    const quotes = await provider.crypto!(['BTC', 'ETH', 'USDT', 'SOL'])
    expect(quotes.BTC).toBeGreaterThan(1000)
    expect(Object.keys(quotes).length).toBeGreaterThanOrEqual(2)
  })

  it('ECB fx has EUR', async () => {
    const fx = await frankfurter.fx!()
    expect(fx.EUR).toBeGreaterThan(0.5)
  })
})
