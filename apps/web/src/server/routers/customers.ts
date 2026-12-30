import { z } from 'zod'
import * as core from '@zpay/core'
import { db } from '@zpay/db'
import { router, storeProcedure } from '../trpc'

const address = z.record(z.string(), z.string()).nullable().optional()
const customerInput = z.object({ email: z.string().max(200).optional(), name: z.string().max(200).optional(), phone: z.string().max(40).optional(), address, metadata: z.record(z.string(), z.string()).optional() })

export const customersRouter = router({
  list: storeProcedure.input(z.object({ cursor: z.string().nullish(), query: z.string().optional() }).optional()).query(async ({ input, ctx }) => {
    const page = await core.listCustomers(ctx.zctx, { startingAfter: input?.cursor, query: input?.query?.trim() || undefined, limit: 50 })
    const stats = await db.invoice.groupBy({ by: ['customerId'], where: { customerId: { in: page.data.map(customer => customer.id) }, status: 'paid' }, _sum: { amount: true }, _count: { _all: true } })
    return {
      data: page.data.map(customer => {
        const stat = stats.find(entry => entry.customerId === customer.id)
        return { ...core.serializeCustomer(customer), payments_count: stat?._count._all ?? 0, total_spent: stat?._sum.amount?.toString() ?? '0' }
      }),
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
    }
  }),
  get: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => {
    const customer = await core.getCustomer(ctx.zctx, input.id)
    const [invoices, subscriptions, transactions] = await Promise.all([
      db.invoice.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
      db.subscription.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: 'desc' } }),
      core.listBalanceTransactions(ctx.zctx, customer.id, { limit: 50 }),
    ])
    return {
      customer: core.serializeCustomer(customer),
      invoices: invoices.map(invoice => core.serializeInvoice(invoice)),
      subscriptions: subscriptions.map(core.serializeSubscription),
      balanceTransactions: transactions.data.map(core.serializeBalanceTransaction),
    }
  }),
  create: storeProcedure.input(customerInput).mutation(async ({ input, ctx }) => core.serializeCustomer(await core.createCustomer(ctx.zctx, input))),
  update: storeProcedure.input(customerInput.extend({ id: z.string() })).mutation(async ({ input: { id, ...patch }, ctx }) => core.serializeCustomer(await core.updateCustomer(ctx.zctx, id, patch))),
  delete: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.deleteCustomer(ctx.zctx, input.id).then(() => ({ ok: true }))),
  adjustBalance: storeProcedure
    .input(z.object({ id: z.string(), currency: z.string().length(3), amount: z.string(), description: z.string().max(300).optional() }))
    .mutation(async ({ input: { id, ...rest }, ctx }) => {
      const entry = await core.adjustCustomerBalance(ctx.zctx, id, rest)
      return entry ? core.serializeBalanceTransaction(entry) : null
    }),
  portalLink: storeProcedure.input(z.object({ id: z.string(), returnUrl: z.string().optional() })).mutation(({ input, ctx }) => core.createPortalSession(ctx.zctx, input.id, input.returnUrl)),
})
