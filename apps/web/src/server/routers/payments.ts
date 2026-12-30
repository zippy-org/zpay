import { z } from 'zod'
import * as core from '@zpay/core'
import { db } from '@zpay/db'
import { router, storeProcedure } from '../trpc'

const listInput = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  cursor: z.string().nullish(),
  status: z.array(z.string()).optional(),
  exception: z.array(z.string()).optional(),
  customerId: z.string().optional(),
  subscriptionId: z.string().optional(),
  asset: z.string().optional(),
  query: z.string().max(200).optional(),
  from: z.date().optional(),
  to: z.date().optional(),
})

const toFilters = (input: z.infer<typeof listInput>): core.InvoiceFilters => ({
  limit: input.limit ?? 25,
  startingAfter: input.cursor ?? undefined,
  status: input.status,
  exception: input.exception,
  customerId: input.customerId,
  subscriptionId: input.subscriptionId,
  asset: input.asset,
  query: input.query?.trim() || undefined,
  createdGte: input.from,
  createdLte: input.to,
})

export const paymentsRouter = router({
  list: storeProcedure.input(listInput).query(async ({ input, ctx }) => {
    const page = await core.listInvoices(ctx.zctx, toFilters(input))
    return { data: page.data.map(invoice => core.serializeInvoice(invoice)), hasMore: page.hasMore, nextCursor: page.nextCursor }
  }),

  counts: storeProcedure.query(async ({ ctx }) => {
    const rows = await db.invoice.groupBy({ by: ['status'], where: { storeId: ctx.zctx.storeId, livemode: ctx.zctx.livemode }, _count: { _all: true } })
    const exceptions = await db.invoice.count({ where: { storeId: ctx.zctx.storeId, livemode: ctx.zctx.livemode, exception: { in: ['underpaid', 'overpaid', 'paid_late'] } } })
    return { ...Object.fromEntries(rows.map(row => [row.status, row._count._all])), exceptions, all: rows.reduce((sum, row) => sum + row._count._all, 0) } as Record<string, number>
  }),

  get: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => {
    const invoice = await core.getInvoice(ctx.zctx, input.id)
    const [events, refunds, customer, subscription] = await Promise.all([
      db.event.findMany({ where: { storeId: ctx.zctx.storeId, livemode: ctx.zctx.livemode, OR: [{ objectId: invoice.id }, { data: { path: ['invoice'], equals: invoice.id } }] }, orderBy: { createdAt: 'desc' }, take: 50 }),
      db.refund.findMany({ where: { invoiceId: invoice.id }, orderBy: { createdAt: 'desc' } }),
      invoice.customerId ? db.customer.findUnique({ where: { id: invoice.customerId } }) : null,
      invoice.subscriptionId ? db.subscription.findUnique({ where: { id: invoice.subscriptionId } }) : null,
    ])
    const refundable = await core.refundableAmount(db, invoice)
    return {
      invoice: { ...core.serializeInvoice(invoice), payment_options: invoice.options.map(core.serializePaymentOption) },
      events: events.map(core.serializeEvent),
      refunds: refunds.map(core.serializeRefund),
      refundable: refundable.toFixed(2),
      customer: customer ? core.serializeCustomer(customer) : null,
      subscription: subscription ? core.serializeSubscription(subscription) : null,
    }
  }),

  create: storeProcedure
    .input(
      z.object({
        amount: z.string(),
        currency: z.string().min(3).max(5),
        description: z.string().max(500).optional(),
        orderId: z.string().max(200).optional(),
        customerId: z.string().optional(),
        customerEmail: z.string().max(200).optional(),
        allowedAssets: z.array(z.string()).optional(),
        expiresInMinutes: z.number().int().optional(),
        metadata: z.record(z.string(), z.string()).optional(),
        applyCustomerBalance: z.boolean().optional(),
        sendEmail: z.boolean().optional(),
      }),
    )
    .mutation(async ({ input: { sendEmail, ...input }, ctx }) => {
      const invoice = await core.createInvoice(ctx.zctx, input)
      return core.serializeInvoice(sendEmail && input.customerEmail ? await core.sendInvoiceEmail(ctx.zctx, invoice.id) : invoice)
    }),
  sendEmail: storeProcedure.input(z.object({ id: z.string(), email: z.string().max(200).optional() })).mutation(async ({ input, ctx }) => core.serializeInvoice(await core.sendInvoiceEmail(ctx.zctx, input.id, input.email))),

  update: storeProcedure.input(z.object({ id: z.string(), description: z.string().optional(), orderId: z.string().optional(), metadata: z.record(z.string(), z.string()).optional() })).mutation(async ({ input: { id, ...patch }, ctx }) => core.serializeInvoice(await core.updateInvoice(ctx.zctx, id, patch))),
  cancel: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => core.serializeInvoice(await core.cancelInvoice(ctx.zctx, input.id))),
  mark: storeProcedure.input(z.object({ id: z.string(), status: z.enum(['paid', 'invalid']), reason: z.string().min(1).max(500) })).mutation(async ({ input, ctx }) => core.serializeInvoice(await core.markInvoice(ctx.zctx, input.id, input.status, input.reason))),
  simulate: storeProcedure
    .input(z.object({ id: z.string(), asset: z.string().optional(), mode: z.enum(['exact', 'partial', 'over']).optional(), confirm: z.boolean().optional() }))
    .mutation(async ({ input: { id, ...rest }, ctx }) => core.serializePayment(await core.simulatePayment(ctx.zctx, id, rest))),
  confirmSimulated: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input }) => core.confirmSimulatedPayments({ invoiceId: input.id }).then(count => ({ count }))),
  acceptHeld: storeProcedure.input(z.object({ paymentId: z.string() })).mutation(({ input, ctx }) => core.acceptHeldPayment(ctx.zctx, input.paymentId).then(() => ({ ok: true }))),

  /** CSV export of the current filters (up to 5 000 rows). */
  exportCsv: storeProcedure.input(listInput).mutation(async ({ input, ctx }) => {
    const rows = await db.invoice.findMany({ where: core.invoiceWhere(ctx.zctx, toFilters(input)), orderBy: { createdAt: 'desc' }, take: 5_000, include: { payments: true } })
    const header = ['id', 'number', 'created', 'status', 'exception', 'amount', 'currency', 'amount_paid', 'customer_email', 'order_id', 'description', 'assets', 'txids']
    const escape = (value: unknown) => {
      const text = String(value ?? '')
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
    }
    const lines = rows.map(invoice =>
      [invoice.id, invoice.number, invoice.createdAt.toISOString(), invoice.status, invoice.exception, invoice.amount.toString(), invoice.currency, invoice.amountPaid.toString(), invoice.customerEmail, invoice.orderId, invoice.description, [...new Set(invoice.payments.map(payment => payment.asset))].join(' '), invoice.payments.map(payment => payment.txid).join(' ')]
        .map(escape)
        .join(','),
    )
    return { filename: `zpay-payments-${new Date().toISOString().slice(0, 10)}.csv`, csv: [header.join(','), ...lines].join('\n') }
  }),

  /** Recent on-chain payments (Balances page activity). */
  recentPayments: storeProcedure.input(z.object({ limit: z.number().int().max(100).optional() }).optional()).query(async ({ input, ctx }) => {
    const page = await core.listPayments(ctx.zctx, { limit: input?.limit ?? 20 })
    return page.data.map(payment => core.serializePayment(payment))
  }),
})
