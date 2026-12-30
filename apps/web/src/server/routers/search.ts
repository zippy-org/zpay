import { z } from 'zod'
import { db } from '@zpay/db'
import { router, storeProcedure } from '../trpc'

/** Global search (⌘K): invoices by id/number/email/address/txid, customers, products, links. */
export const searchRouter = router({
  query: storeProcedure.input(z.object({ q: z.string().trim().min(2).max(200) })).query(async ({ input, ctx }) => {
    const scope = { storeId: ctx.zctx.storeId, livemode: ctx.zctx.livemode }
    const contains = { contains: input.q, mode: 'insensitive' as const }
    // addresses and tx hashes: partial matches from 6 characters (people paste the first chars)
    const chain = input.q.length >= 6 ? { contains: input.q } : { equals: input.q }
    const [invoices, customers, products, subscriptions, payouts] = await Promise.all([
      db.invoice.findMany({
        where: { ...scope, OR: [{ id: input.q }, { number: contains }, { orderId: contains }, { customerEmail: contains }, { description: contains }, { options: { some: { address: chain } } }, { payments: { some: { OR: [{ txid: chain }, { fromAddress: chain }] } } }] },
        take: 6,
        orderBy: { createdAt: 'desc' },
        select: { id: true, number: true, amount: true, currency: true, status: true, customerEmail: true },
      }),
      db.customer.findMany({ where: { ...scope, deletedAt: null, OR: [{ id: input.q }, { email: contains }, { name: contains }] }, take: 5, select: { id: true, email: true, name: true } }),
      db.product.findMany({ where: { ...scope, OR: [{ id: input.q }, { name: contains }] }, take: 5, select: { id: true, name: true, active: true } }),
      db.subscription.findMany({ where: { ...scope, id: input.q }, take: 3, select: { id: true, status: true } }),
      db.payout.findMany({ where: { ...scope, OR: [{ id: input.q }, { destination: chain }, { txid: chain }] }, take: 5, orderBy: { createdAt: 'desc' }, select: { id: true, asset: true, status: true, destination: true } }),
    ])
    return {
      invoices: invoices.map(invoice => ({ ...invoice, amount: invoice.amount.toString() })),
      customers,
      products,
      subscriptions,
      payouts,
    }
  }),
})
