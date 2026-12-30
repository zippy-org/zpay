import { z } from 'zod'
import * as core from '@zpay/core'
import { db } from '@zpay/db'
import { router, storeProcedure } from '../trpc'

export const subscriptionsRouter = router({
  list: storeProcedure.input(z.object({ cursor: z.string().nullish(), status: z.array(z.string()).optional(), customerId: z.string().optional() }).optional()).query(async ({ input, ctx }) => {
    const page = await core.listSubscriptions(ctx.zctx, { startingAfter: input?.cursor, status: input?.status, customerId: input?.customerId, limit: 50 })
    const [customers, products] = await Promise.all([
      db.customer.findMany({ where: { id: { in: page.data.map(entry => entry.customerId) } }, select: { id: true, email: true, name: true } }),
      db.product.findMany({ where: { id: { in: page.data.map(entry => entry.productId) } }, select: { id: true, name: true } }),
    ])
    return {
      data: page.data.map(entry => ({ ...core.serializeSubscription(entry), customer_email: customers.find(c => c.id === entry.customerId)?.email ?? null, customer_name: customers.find(c => c.id === entry.customerId)?.name ?? null, product_name: products.find(p => p.id === entry.productId)?.name ?? null })),
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
    }
  }),
  counts: storeProcedure.query(async ({ ctx }) => {
    const rows = await db.subscription.groupBy({ by: ['status'], where: { storeId: ctx.zctx.storeId, livemode: ctx.zctx.livemode }, _count: { _all: true } })
    return Object.fromEntries(rows.map(row => [row.status, row._count._all]))
  }),
  /** MRR per currency (intervals normalized to a 30-day month) + churn over the last 30 days. */
  summary: storeProcedure.query(async ({ ctx }) => {
    const scope = { storeId: ctx.zctx.storeId, livemode: ctx.zctx.livemode }
    const since = new Date(Date.now() - 30 * 86_400_000)
    const [live, churned, started] = await Promise.all([
      db.subscription.findMany({ where: { ...scope, status: { in: ['active', 'past_due'] } }, select: { currency: true, unitAmount: true, quantity: true, interval: true, intervalCount: true } }),
      db.subscription.count({ where: { ...scope, endedAt: { gte: since } } }),
      db.subscription.count({ where: { ...scope, createdAt: { gte: since } } }),
    ])
    const perMonth: Record<string, number> = { day: 30, week: 30 / 7, month: 1, year: 1 / 12 }
    const mrr = new Map<string, core.Decimal>()
    for (const entry of live) {
      const monthly = core.dec(entry.unitAmount).mul(entry.quantity).mul(perMonth[entry.interval] ?? 1).div(entry.intervalCount || 1)
      mrr.set(entry.currency, (mrr.get(entry.currency) ?? core.dec(0)).add(monthly))
    }
    return { mrr: [...mrr].map(([currency, amount]) => ({ currency, amount: amount.toFixed(2) })), churned30d: churned, started30d: started }
  }),
  get: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => {
    const subscription = await core.getSubscription(ctx.zctx, input.id)
    const [customer, product, invoices, events] = await Promise.all([
      db.customer.findUnique({ where: { id: subscription.customerId }, include: { balances: true } }),
      db.product.findUnique({ where: { id: subscription.productId } }),
      db.invoice.findMany({ where: { subscriptionId: subscription.id }, orderBy: { createdAt: 'desc' } }),
      db.event.findMany({ where: { objectId: subscription.id }, orderBy: { createdAt: 'desc' }, take: 30 }),
    ])
    return {
      subscription: core.serializeSubscription(subscription),
      customer: customer ? core.serializeCustomer(customer) : null,
      product: product ? core.serializeProduct(product) : null,
      invoices: invoices.map(invoice => core.serializeInvoice(invoice)),
      events: events.map(core.serializeEvent),
    }
  }),
  create: storeProcedure
    .input(z.object({ customerId: z.string(), priceId: z.string(), quantity: z.number().int().min(1).optional(), trialDays: z.number().int().min(0).optional(), couponId: z.string().optional(), collectionMethod: z.enum(['charge_balance_then_invoice', 'send_invoice']).optional() }))
    .mutation(async ({ input, ctx }) => core.serializeSubscription(await core.createSubscription(ctx.zctx, input))),
  cancel: storeProcedure.input(z.object({ id: z.string(), atPeriodEnd: z.boolean(), reason: z.string().optional() })).mutation(async ({ input, ctx }) => core.serializeSubscription(await core.cancelSubscription(ctx.zctx, input.id, input))),
  resume: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => core.serializeSubscription(await core.resumeSubscription(ctx.zctx, input.id))),
  pause: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => core.serializeSubscription(await core.pauseSubscription(ctx.zctx, input.id))),
  changePrice: storeProcedure.input(z.object({ id: z.string(), priceId: z.string(), quantity: z.number().int().optional(), prorate: z.boolean().optional() })).mutation(async ({ input: { id, ...rest }, ctx }) => core.serializeSubscription(await core.changeSubscriptionPrice(ctx.zctx, id, rest))),
})
