import { db } from '@zpay/db'
import { findAsset } from '../assets'
import { Decimal, dec, fromAtomic } from '../lib/money'
import { fxRate } from '../rates/service'
import type { Ctx } from './context'

export type Range = { from: Date; to: Date }

const monthlyFactor = (interval: string, count: number) => {
  const perMonth = { day: 30.4375, week: 4.348, month: 1, year: 1 / 12 }[interval] ?? 1
  return perMonth / count
}

/** Converts amounts of mixed currencies into the store currency (best-effort via USD). */
const converter = async (target: string) => {
  const targetRate = await fxRate(target).catch(() => null)
  const cache = new Map<string, Decimal | null>()
  return async (amount: Decimal, currency: string): Promise<Decimal | null> => {
    if (currency === target) return amount
    if (!cache.has(currency)) cache.set(currency, await fxRate(currency).catch(() => null))
    const source = cache.get(currency)
    return source && targetRate ? amount.div(source).mul(targetRate) : null
  }
}

export const dashboardOverview = async (ctx: Ctx, range: Range) => {
  const store = await db.store.findUniqueOrThrow({ where: { id: ctx.storeId } })
  const currency = store.defaultCurrency
  const convert = await converter(currency)
  const scope = { storeId: ctx.storeId, livemode: ctx.livemode }
  const [paid, created, customers, subscriptions, refundsPending, payoutsPending, openInvoices, attention] = await Promise.all([
    db.invoice.findMany({ where: { ...scope, status: 'paid', paidAt: { gte: range.from, lte: range.to } }, select: { amount: true, currency: true, paidAt: true } }),
    db.invoice.count({ where: { ...scope, createdAt: { gte: range.from, lte: range.to }, status: { not: 'canceled' } } }),
    db.customer.count({ where: { ...scope, createdAt: { gte: range.from, lte: range.to }, deletedAt: null } }),
    db.subscription.findMany({ where: { ...scope, status: { in: ['active', 'trialing', 'past_due'] } }, select: { status: true, unitAmount: true, quantity: true, interval: true, intervalCount: true, currency: true } }),
    db.refund.count({ where: { ...scope, status: { in: ['pending_claim', 'claimed', 'approved'] } } }),
    db.payout.count({ where: { ...scope, status: { in: ['pending', 'approved'] } } }),
    db.invoice.count({ where: { ...scope, status: { in: ['open', 'processing'] } } }),
    db.invoice.count({ where: { ...scope, OR: [{ exception: { in: ['underpaid', 'overpaid', 'paid_late'] } }, { payments: { some: { status: 'held' } } }], createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } } }),
  ])
  let gross = new Decimal(0)
  const days = new Map<string, { volume: Decimal; count: number }>()
  for (const invoice of paid) {
    const value = (await convert(dec(invoice.amount), invoice.currency)) ?? new Decimal(0)
    gross = gross.add(value)
    const day = invoice.paidAt!.toISOString().slice(0, 10)
    const entry = days.get(day) ?? { volume: new Decimal(0), count: 0 }
    entry.volume = entry.volume.add(value)
    entry.count++
    days.set(day, entry)
  }
  const series: Array<{ date: string; volume: string; count: number }> = []
  for (let cursor = new Date(range.from); cursor <= range.to; cursor = new Date(cursor.getTime() + 86_400_000)) {
    const day = cursor.toISOString().slice(0, 10)
    const entry = days.get(day)
    series.push({ date: day, volume: (entry?.volume ?? new Decimal(0)).toFixed(2), count: entry?.count ?? 0 })
  }
  let mrr = new Decimal(0)
  for (const subscription of subscriptions.filter(entry => entry.status === 'active')) {
    const monthly = dec(subscription.unitAmount).mul(subscription.quantity).mul(monthlyFactor(subscription.interval, subscription.intervalCount))
    mrr = mrr.add((await convert(monthly, subscription.currency)) ?? 0)
  }
  const byAssetRows = await db.payment.groupBy({
    by: ['asset'],
    where: { ...scope, status: 'confirmed', detectedAt: { gte: range.from, lte: range.to } },
    _count: { _all: true },
    _sum: { amountAtomic: true },
  })
  const assetFiat = await db.payment.findMany({ where: { ...scope, status: 'confirmed', detectedAt: { gte: range.from, lte: range.to } }, select: { asset: true, amountFiat: true, invoice: { select: { currency: true } } } })
  const fiatByAsset = new Map<string, Decimal>()
  for (const payment of assetFiat) {
    const value = (await convert(dec(payment.amountFiat), payment.invoice?.currency ?? currency)) ?? new Decimal(0)
    fiatByAsset.set(payment.asset, (fiatByAsset.get(payment.asset) ?? new Decimal(0)).add(value))
  }
  const byAsset = byAssetRows
    .map(row => ({
      asset: row.asset,
      count: row._count._all,
      amount: fromAtomic(dec(row._sum.amountAtomic ?? 0).toFixed(0), findAsset(row.asset)?.decimals ?? 8),
      volume: (fiatByAsset.get(row.asset) ?? new Decimal(0)).toFixed(2),
    }))
    .sort((a, b) => Number(b.volume) - Number(a.volume))
  return {
    currency,
    grossVolume: gross.toFixed(2),
    paidCount: paid.length,
    createdCount: created,
    conversionRate: created ? paid.length / created : 0,
    averageOrder: paid.length ? gross.div(paid.length).toFixed(2) : '0.00',
    newCustomers: customers,
    activeSubscriptions: subscriptions.filter(entry => entry.status !== 'past_due').length,
    pastDueSubscriptions: subscriptions.filter(entry => entry.status === 'past_due').length,
    mrr: mrr.toFixed(2),
    pendingRefunds: refundsPending,
    pendingPayouts: payoutsPending,
    openInvoices,
    needsAttention: attention,
    series,
    byAsset,
  }
}

/** Totals received per asset (non-custodial: funds sit in the merchant's wallets). */
export const receivedBalances = async (ctx: Ctx) => {
  const scope = { storeId: ctx.storeId, livemode: ctx.livemode }
  const [received, paidOut, pending] = await Promise.all([
    db.payment.groupBy({ by: ['asset', 'chain'], where: { ...scope, status: 'confirmed' }, _sum: { amountAtomic: true }, _count: { _all: true } }),
    db.payout.groupBy({ by: ['asset'], where: { ...scope, status: { in: ['sent', 'confirmed'] } }, _sum: { amountAtomic: true } }),
    db.payment.groupBy({ by: ['asset'], where: { ...scope, status: 'pending' }, _sum: { amountAtomic: true } }),
  ])
  return received
    .map(row => {
      const decimals = findAsset(row.asset)?.decimals ?? 8
      const out = paidOut.find(entry => entry.asset === row.asset)?._sum.amountAtomic ?? 0
      const incoming = pending.find(entry => entry.asset === row.asset)?._sum.amountAtomic ?? 0
      return {
        asset: row.asset,
        chain: row.chain,
        payments: row._count._all,
        received: fromAtomic(dec(row._sum.amountAtomic ?? 0).toFixed(0), decimals),
        paidOut: fromAtomic(dec(out).toFixed(0), decimals),
        net: fromAtomic(dec(row._sum.amountAtomic ?? 0).minus(out).toFixed(0), decimals),
        pending: fromAtomic(dec(incoming).toFixed(0), decimals),
      }
    })
    .sort((a, b) => b.payments - a.payments)
}
