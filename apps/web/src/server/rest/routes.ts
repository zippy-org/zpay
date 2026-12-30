import { z } from 'zod'
import * as core from '@zpay/core'
import { db } from '@zpay/db'
import type { Ctx, Permission } from '@zpay/core'

export type RouteContext = { ctx: Ctx; params: Record<string, string>; body: Record<string, unknown>; query: URLSearchParams; keyType: core.ApiKeyType }
export type Route = {
  method: 'GET' | 'POST' | 'DELETE'
  path: string
  tag: string
  summary: string
  permission: Permission | null
  body?: z.ZodTypeAny
  /** publishable keys may only call routes flagged here */
  publishable?: boolean
  handler: (input: RouteContext) => Promise<unknown>
}

const list = <T>(page: { data: T[]; hasMore: boolean }, url: string) => ({ object: 'list', data: page.data, has_more: page.hasMore, url })
const pageParams = (query: URLSearchParams) => ({ limit: query.get('limit') ? Number(query.get('limit')) : undefined, startingAfter: query.get('starting_after') ?? undefined })
const metadata = z.record(z.string(), z.string()).optional()
const money = z.string().regex(/^\d+(\.\d+)?$/, 'Decimal string, e.g. "49.90"')

const lineItem = z.object({
  price: z.string().optional(),
  price_data: z.object({ currency: z.string(), unit_amount: money, product_data: z.object({ name: z.string(), description: z.string().optional(), images: z.array(z.string()).optional() }), recurring: z.object({ interval: z.enum(['day', 'week', 'month', 'year']), interval_count: z.number().int().optional() }).optional() }).optional(),
  quantity: z.number().int().min(1).optional(),
  adjustable_quantity: z.object({ enabled: z.boolean(), minimum: z.number().int().optional(), maximum: z.number().int().optional() }).optional(),
})

const collect = z.object({ email: z.boolean().optional(), name: z.boolean().optional(), phone: z.boolean().optional(), address: z.enum(['none', 'billing', 'shipping']).optional(), terms: z.boolean().optional() }).optional()

export const ROUTES: Route[] = [
  // ───────── Invoices ─────────
  {
    method: 'POST', path: '/invoices', tag: 'Invoices', summary: 'Create an invoice', permission: 'payments:write',
    body: z.object({ amount: money, currency: z.string().optional(), description: z.string().optional(), order_id: z.string().optional(), customer: z.string().optional(), customer_email: z.string().optional(), allowed_assets: z.array(z.string()).optional(), expires_in_minutes: z.number().int().optional(), payment_tolerance_bps: z.number().int().optional(), confirmations: z.number().int().optional(), redirect_url: z.string().optional(), theme: z.string().optional(), locale: z.string().optional(), apply_customer_balance: z.boolean().optional(), metadata }),
    handler: async ({ ctx, body }) => core.serializeInvoice(await core.createInvoice(ctx, { amount: String(body.amount), currency: body.currency as string, description: body.description as string, orderId: body.orderId as string, customerId: body.customer as string, customerEmail: body.customerEmail as string, allowedAssets: body.allowedAssets as string[], expiresInMinutes: body.expiresInMinutes as number, toleranceBps: body.paymentToleranceBps as number, confirmations: body.confirmations as number, redirectUrl: body.redirectUrl as string, themeId: body.theme as string, locale: body.locale as string, applyCustomerBalance: body.applyCustomerBalance as boolean, metadata: body.metadata as Record<string, string> })),
  },
  {
    method: 'GET', path: '/invoices', tag: 'Invoices', summary: 'List invoices (filters: status, customer, created[gte], created[lte], query)', permission: 'payments:read',
    handler: async ({ ctx, query }) => {
      const page = await core.listInvoices(ctx, { ...pageParams(query), status: query.getAll('status'), customerId: query.get('customer') ?? undefined, query: query.get('query') ?? undefined, createdGte: query.get('created[gte]') ? new Date(Number(query.get('created[gte]')) * 1000) : undefined, createdLte: query.get('created[lte]') ? new Date(Number(query.get('created[lte]')) * 1000) : undefined })
      return list({ ...page, data: page.data.map(invoice => core.serializeInvoice(invoice)) }, '/v1/invoices')
    },
  },
  { method: 'GET', path: '/invoices/:id', tag: 'Invoices', summary: 'Retrieve an invoice with its payment options and payments', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializeInvoice(await core.getInvoice(ctx, params.id!)) },
  { method: 'POST', path: '/invoices/:id', tag: 'Invoices', summary: 'Update description, order id or metadata', permission: 'payments:write', body: z.object({ description: z.string().optional(), order_id: z.string().optional(), metadata }), handler: async ({ ctx, params, body }) => core.serializeInvoice(await core.updateInvoice(ctx, params.id!, body as never)) },
  { method: 'POST', path: '/invoices/:id/cancel', tag: 'Invoices', summary: 'Cancel an unpaid invoice', permission: 'payments:write', handler: async ({ ctx, params }) => core.serializeInvoice(await core.cancelInvoice(ctx, params.id!)) },
  { method: 'POST', path: '/invoices/:id/send', tag: 'Invoices', summary: 'Email the payment page to the customer (optional `email` overrides customer_email)', permission: 'payments:write', body: z.object({ email: z.string().optional() }), handler: async ({ ctx, params, body }) => core.serializeInvoice(await core.sendInvoiceEmail(ctx, params.id!, body.email as string | undefined)) },
  { method: 'POST', path: '/invoices/:id/mark', tag: 'Invoices', summary: 'Manually mark as paid or invalid', permission: 'payments:write', body: z.object({ status: z.enum(['paid', 'invalid']), reason: z.string() }), handler: async ({ ctx, params, body }) => core.serializeInvoice(await core.markInvoice(ctx, params.id!, body.status as 'paid', String(body.reason))) },
  { method: 'POST', path: '/invoices/:id/quote', tag: 'Invoices', summary: 'Get (or refresh) the payment address & crypto amount for an asset — for white-label checkouts', permission: 'payments:write', body: z.object({ asset: z.string() }), handler: async ({ ctx, params, body }) => core.serializePaymentOption(await core.quoteInvoice(ctx.storeId, ctx.livemode, params.id!, String(body.asset))) },
  { method: 'POST', path: '/test_helpers/invoices/:id/simulate_payment', tag: 'Test helpers', summary: 'Test mode: simulate an on-chain payment (exact, partial or over)', permission: 'payments:write', body: z.object({ asset: z.string().optional(), mode: z.enum(['exact', 'partial', 'over']).optional(), confirm: z.boolean().optional() }), handler: async ({ ctx, params, body }) => core.serializePayment(await core.simulatePayment(ctx, params.id!, body as core.SimulateInput)) },

  // ───────── Payments ─────────
  { method: 'GET', path: '/payments', tag: 'Payments', summary: 'List on-chain payments', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listPayments(ctx, { ...pageParams(query), invoiceId: query.get('invoice') ?? undefined, asset: query.get('asset') ?? undefined, status: query.get('status') ?? undefined }); return list({ ...page, data: page.data.map(payment => core.serializePayment(payment)) }, '/v1/payments') } },
  { method: 'GET', path: '/payments/:id', tag: 'Payments', summary: 'Retrieve a payment', permission: 'payments:read', handler: async ({ ctx, params }) => { const payment = await db.payment.findFirst({ where: { id: params.id, storeId: ctx.storeId, livemode: ctx.livemode } }); if (!payment) throw core.notFound('payment', params.id); return core.serializePayment(payment) } },

  // ───────── Checkout ─────────
  {
    method: 'POST', path: '/checkout/sessions', tag: 'Checkout', summary: 'Create a hosted checkout session', permission: 'payments:write', publishable: true,
    body: z.object({ line_items: z.array(lineItem).min(1), mode: z.enum(['payment', 'subscription']).optional(), success_url: z.string().optional(), cancel_url: z.string().optional(), customer: z.string().optional(), customer_email: z.string().optional(), client_reference_id: z.string().optional(), allow_promotion_codes: z.boolean().optional(), promotion_code: z.string().optional(), allowed_assets: z.array(z.string()).optional(), theme: z.string().optional(), locale: z.string().optional(), expires_in_minutes: z.number().int().optional(), collect, subscription_data: z.object({ trial_period_days: z.number().int().optional(), metadata }).optional(), metadata }),
    handler: async ({ ctx, body, keyType }) => {
      const input = body as Record<string, unknown> & { subscriptionData?: { trialPeriodDays?: number; metadata?: Record<string, string> } }
      return core.serializeCheckoutSession(await core.createCheckoutSession(keyType === 'publishable' ? { ...ctx, actor: { type: 'system' } } : ctx, { ...(input as unknown as core.CreateSessionInput), customerId: input.customer as string, themeId: input.theme as string, subscriptionData: input.subscriptionData ? { trialDays: input.subscriptionData.trialPeriodDays, metadata: input.subscriptionData.metadata } : undefined, restrictToPrices: keyType === 'publishable' }))
    },
  },
  { method: 'GET', path: '/checkout/sessions', tag: 'Checkout', summary: 'List checkout sessions', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listCheckoutSessions(ctx, { ...pageParams(query), status: query.get('status') ?? undefined, paymentLinkId: query.get('payment_link') ?? undefined }); return list({ ...page, data: page.data.map(core.serializeCheckoutSession) }, '/v1/checkout/sessions') } },
  { method: 'GET', path: '/checkout/sessions/:id', tag: 'Checkout', summary: 'Retrieve a checkout session', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializeCheckoutSession(await core.getCheckoutSession(ctx, params.id!)) },
  { method: 'POST', path: '/checkout/sessions/:id/expire', tag: 'Checkout', summary: 'Expire an open session', permission: 'payments:write', handler: async ({ ctx, params }) => core.serializeCheckoutSession(await core.expireCheckoutSession(ctx, params.id!)) },
  {
    method: 'POST', path: '/payment_links', tag: 'Payment links', summary: 'Create a reusable payment link', permission: 'catalog:write',
    body: z.object({ name: z.string().optional(), line_items: z.array(z.object({ price: z.string(), quantity: z.number().int().optional(), adjustable_quantity: z.object({ enabled: z.boolean(), minimum: z.number().int().optional(), maximum: z.number().int().optional() }).optional() })).min(1), allow_promotion_codes: z.boolean().optional(), after_completion: z.object({ type: z.enum(['hosted', 'redirect']), url: z.string().optional(), message: z.string().optional() }).optional(), collect, allowed_assets: z.array(z.string()).optional(), theme: z.string().optional(), max_redemptions: z.number().int().optional(), metadata }),
    handler: async ({ ctx, body }) => core.serializePaymentLink(await core.createPaymentLink(ctx, { ...(body as unknown as core.PaymentLinkInput), themeId: body.theme as string })),
  },
  { method: 'GET', path: '/payment_links', tag: 'Payment links', summary: 'List payment links', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listPaymentLinks(ctx, pageParams(query)); return list({ ...page, data: page.data.map(core.serializePaymentLink) }, '/v1/payment_links') } },
  { method: 'GET', path: '/payment_links/:id', tag: 'Payment links', summary: 'Retrieve a payment link', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializePaymentLink(await core.getPaymentLink(ctx, params.id!)) },
  { method: 'POST', path: '/payment_links/:id', tag: 'Payment links', summary: 'Update a payment link (e.g. active: false)', permission: 'catalog:write', body: z.object({ active: z.boolean().optional(), name: z.string().optional(), allow_promotion_codes: z.boolean().optional(), max_redemptions: z.number().int().nullable().optional(), metadata }), handler: async ({ ctx, params, body }) => core.serializePaymentLink(await core.updatePaymentLink(ctx, params.id!, body as never)) },

  // ───────── Catalog ─────────
  { method: 'POST', path: '/products', tag: 'Products', summary: 'Create a product', permission: 'catalog:write', body: z.object({ name: z.string(), description: z.string().optional(), images: z.array(z.string()).optional(), unit_label: z.string().optional(), active: z.boolean().optional(), metadata }), handler: async ({ ctx, body }) => core.serializeProduct(await core.createProduct(ctx, body as never)) },
  { method: 'GET', path: '/products', tag: 'Products', summary: 'List products', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listProducts(ctx, { ...pageParams(query), active: query.get('active') === null ? undefined : query.get('active') === 'true' }); return list({ ...page, data: page.data.map(core.serializeProduct) }, '/v1/products') } },
  { method: 'GET', path: '/products/:id', tag: 'Products', summary: 'Retrieve a product with its prices', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializeProduct(await core.getProduct(ctx, params.id!)) },
  { method: 'POST', path: '/products/:id', tag: 'Products', summary: 'Update a product', permission: 'catalog:write', body: z.object({ name: z.string().optional(), description: z.string().optional(), images: z.array(z.string()).optional(), active: z.boolean().optional(), metadata }), handler: async ({ ctx, params, body }) => core.serializeProduct(await core.updateProduct(ctx, params.id!, body as never)) },
  { method: 'DELETE', path: '/products/:id', tag: 'Products', summary: 'Archive a product', permission: 'catalog:write', handler: async ({ ctx, params }) => { await core.deleteProduct(ctx, params.id!); return { id: params.id, object: 'product', deleted: true } } },
  {
    method: 'POST', path: '/prices', tag: 'Prices', summary: 'Create a price (one-time, recurring or pay-what-you-want)', permission: 'catalog:write',
    body: z.object({ product: z.string(), currency: z.string(), unit_amount: money.optional(), custom_unit_amount: z.object({ minimum: money.optional(), maximum: money.optional(), preset: money.optional() }).optional(), recurring: z.object({ interval: z.enum(['day', 'week', 'month', 'year']), interval_count: z.number().int().optional(), trial_period_days: z.number().int().optional() }).optional(), nickname: z.string().optional(), metadata }),
    handler: async ({ ctx, body }) => {
      const recurring = body.recurring as { interval: 'month'; intervalCount?: number; trialPeriodDays?: number } | undefined
      return core.serializePrice(await core.createPrice(ctx, { productId: String(body.product), currency: String(body.currency), unitAmount: body.unitAmount as string, customUnitAmount: body.customUnitAmount as never, type: recurring ? 'recurring' : 'one_time', interval: recurring?.interval, intervalCount: recurring?.intervalCount, trialDays: recurring?.trialPeriodDays, nickname: body.nickname as string, metadata: body.metadata as Record<string, string> }))
    },
  },
  { method: 'GET', path: '/prices', tag: 'Prices', summary: 'List prices', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listPrices(ctx, { ...pageParams(query), productId: query.get('product') ?? undefined, type: query.get('type') ?? undefined }); return list({ ...page, data: page.data.map(core.serializePrice) }, '/v1/prices') } },
  { method: 'GET', path: '/prices/:id', tag: 'Prices', summary: 'Retrieve a price', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializePrice(await core.getPrice(ctx, params.id!)) },
  { method: 'POST', path: '/prices/:id', tag: 'Prices', summary: 'Update a price (active, nickname, metadata)', permission: 'catalog:write', body: z.object({ active: z.boolean().optional(), nickname: z.string().optional(), metadata }), handler: async ({ ctx, params, body }) => core.serializePrice(await core.updatePrice(ctx, params.id!, body as never)) },
  { method: 'POST', path: '/coupons', tag: 'Coupons', summary: 'Create a coupon', permission: 'catalog:write', body: z.object({ name: z.string().optional(), percent_off: z.number().optional(), amount_off: money.optional(), currency: z.string().optional(), duration: z.enum(['once', 'repeating', 'forever']).optional(), duration_in_cycles: z.number().int().optional(), max_redemptions: z.number().int().optional(), redeem_by: z.number().int().optional(), metadata }), handler: async ({ ctx, body }) => core.serializeCoupon(await core.createCoupon(ctx, { ...(body as never as core.CouponInput), name: String(body.name ?? ''), redeemBy: body.redeemBy ? new Date(Number(body.redeemBy) * 1000) : null })) },
  { method: 'GET', path: '/coupons', tag: 'Coupons', summary: 'List coupons', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listCoupons(ctx, pageParams(query)); return list({ ...page, data: page.data.map(core.serializeCoupon) }, '/v1/coupons') } },
  { method: 'GET', path: '/coupons/:id', tag: 'Coupons', summary: 'Retrieve a coupon', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializeCoupon(await core.getCoupon(ctx, params.id!)) },
  { method: 'DELETE', path: '/coupons/:id', tag: 'Coupons', summary: 'Invalidate a coupon', permission: 'catalog:write', handler: async ({ ctx, params }) => { await core.deleteCoupon(ctx, params.id!); return { id: params.id, object: 'coupon', deleted: true } } },
  { method: 'POST', path: '/promotion_codes', tag: 'Coupons', summary: 'Create a customer-facing promotion code', permission: 'catalog:write', body: z.object({ coupon: z.string(), code: z.string(), max_redemptions: z.number().int().optional(), expires_at: z.number().int().optional(), first_time_transaction: z.boolean().optional(), minimum_amount: money.optional() }), handler: async ({ ctx, body }) => core.serializePromotionCode(await core.createPromotionCode(ctx, { couponId: String(body.coupon), code: String(body.code), maxRedemptions: body.maxRedemptions as number, expiresAt: body.expiresAt ? new Date(Number(body.expiresAt) * 1000) : null, firstTimeOnly: body.firstTimeTransaction as boolean, minimumAmount: body.minimumAmount as string })) },
  { method: 'GET', path: '/promotion_codes', tag: 'Coupons', summary: 'List promotion codes', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listPromotionCodes(ctx, { ...pageParams(query), couponId: query.get('coupon') ?? undefined }); return list({ ...page, data: page.data.map(code => core.serializePromotionCode(code)) }, '/v1/promotion_codes') } },
  { method: 'POST', path: '/promotion_codes/:id', tag: 'Coupons', summary: 'Activate/deactivate a promotion code', permission: 'catalog:write', body: z.object({ active: z.boolean() }), handler: async ({ ctx, params, body }) => core.serializePromotionCode(await core.updatePromotionCode(ctx, params.id!, { active: Boolean(body.active) })) },

  // ───────── Customers ─────────
  { method: 'POST', path: '/customers', tag: 'Customers', summary: 'Create a customer', permission: 'customers:write', body: z.object({ email: z.string().optional(), name: z.string().optional(), phone: z.string().optional(), address: z.record(z.string(), z.string()).optional(), metadata }), handler: async ({ ctx, body }) => core.serializeCustomer(await core.createCustomer(ctx, body as never)) },
  { method: 'GET', path: '/customers', tag: 'Customers', summary: 'List customers (email, query)', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listCustomers(ctx, { ...pageParams(query), email: query.get('email') ?? undefined, query: query.get('query') ?? undefined }); return list({ ...page, data: page.data.map(core.serializeCustomer) }, '/v1/customers') } },
  { method: 'GET', path: '/customers/:id', tag: 'Customers', summary: 'Retrieve a customer with balances', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializeCustomer(await core.getCustomer(ctx, params.id!)) },
  { method: 'POST', path: '/customers/:id', tag: 'Customers', summary: 'Update a customer', permission: 'customers:write', body: z.object({ email: z.string().optional(), name: z.string().optional(), phone: z.string().optional(), address: z.record(z.string(), z.string()).optional(), metadata }), handler: async ({ ctx, params, body }) => core.serializeCustomer(await core.updateCustomer(ctx, params.id!, body as never)) },
  { method: 'DELETE', path: '/customers/:id', tag: 'Customers', summary: 'Delete a customer', permission: 'customers:write', handler: async ({ ctx, params }) => { await core.deleteCustomer(ctx, params.id!); return { id: params.id, object: 'customer', deleted: true } } },
  { method: 'POST', path: '/customers/:id/balance_transactions', tag: 'Customers', summary: 'Credit (positive) or debit (negative) the prepaid balance', permission: 'customers:write', body: z.object({ amount: z.string(), currency: z.string(), description: z.string().optional() }), handler: async ({ ctx, params, body }) => { const entry = await core.adjustCustomerBalance(ctx, params.id!, { amount: String(body.amount), currency: String(body.currency), description: body.description as string }); return entry ? core.serializeBalanceTransaction(entry) : null } },
  { method: 'GET', path: '/customers/:id/balance_transactions', tag: 'Customers', summary: 'List balance transactions', permission: 'payments:read', handler: async ({ ctx, params, query }) => { const page = await core.listBalanceTransactions(ctx, params.id!, pageParams(query)); return list({ ...page, data: page.data.map(core.serializeBalanceTransaction) }, `/v1/customers/${params.id}/balance_transactions`) } },
  { method: 'POST', path: '/billing_portal/sessions', tag: 'Customers', summary: 'Create a customer portal link (subscriptions, invoices, top-ups)', permission: 'customers:write', body: z.object({ customer: z.string(), return_url: z.string().optional() }), handler: async ({ ctx, body }) => { const session = await core.createPortalSession(ctx, String(body.customer), body.returnUrl as string); return { object: 'billing_portal.session', url: session.url, expires_at: core.unix(session.expiresAt) } } },

  // ───────── Subscriptions ─────────
  { method: 'POST', path: '/subscriptions', tag: 'Subscriptions', summary: 'Create a subscription (the first invoice is emailed)', permission: 'subscriptions:write', body: z.object({ customer: z.string(), price: z.string(), quantity: z.number().int().optional(), trial_period_days: z.number().int().optional(), coupon: z.string().optional(), collection_method: z.enum(['charge_balance_then_invoice', 'send_invoice']).optional(), allowed_assets: z.array(z.string()).optional(), metadata }), handler: async ({ ctx, body }) => core.serializeSubscription(await core.createSubscription(ctx, { customerId: String(body.customer), priceId: String(body.price), quantity: body.quantity as number, trialDays: body.trialPeriodDays as number, couponId: body.coupon as string, collectionMethod: body.collectionMethod as never, allowedAssets: body.allowedAssets as string[], metadata: body.metadata as Record<string, string> })) },
  { method: 'GET', path: '/subscriptions', tag: 'Subscriptions', summary: 'List subscriptions', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listSubscriptions(ctx, { ...pageParams(query), status: query.getAll('status'), customerId: query.get('customer') ?? undefined, priceId: query.get('price') ?? undefined }); return list({ ...page, data: page.data.map(core.serializeSubscription) }, '/v1/subscriptions') } },
  { method: 'GET', path: '/subscriptions/:id', tag: 'Subscriptions', summary: 'Retrieve a subscription', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializeSubscription(await core.getSubscription(ctx, params.id!)) },
  { method: 'POST', path: '/subscriptions/:id', tag: 'Subscriptions', summary: 'Change the price (prorated credit)', permission: 'subscriptions:write', body: z.object({ price: z.string(), quantity: z.number().int().optional(), prorate: z.boolean().optional() }), handler: async ({ ctx, params, body }) => core.serializeSubscription(await core.changeSubscriptionPrice(ctx, params.id!, { priceId: String(body.price), quantity: body.quantity as number, prorate: body.prorate as boolean })) },
  { method: 'POST', path: '/subscriptions/:id/cancel', tag: 'Subscriptions', summary: 'Cancel now or at period end', permission: 'subscriptions:write', body: z.object({ at_period_end: z.boolean().optional(), reason: z.string().optional() }), handler: async ({ ctx, params, body }) => core.serializeSubscription(await core.cancelSubscription(ctx, params.id!, { atPeriodEnd: body.atPeriodEnd as boolean, reason: body.reason as string })) },
  { method: 'POST', path: '/subscriptions/:id/resume', tag: 'Subscriptions', summary: 'Resume a paused or scheduled-to-cancel subscription', permission: 'subscriptions:write', handler: async ({ ctx, params }) => core.serializeSubscription(await core.resumeSubscription(ctx, params.id!)) },
  { method: 'POST', path: '/subscriptions/:id/pause', tag: 'Subscriptions', summary: 'Pause billing', permission: 'subscriptions:write', handler: async ({ ctx, params }) => core.serializeSubscription(await core.pauseSubscription(ctx, params.id!)) },

  // ───────── Refunds & payouts ─────────
  { method: 'POST', path: '/refunds', tag: 'Refunds', summary: 'Refund an invoice (claim link emailed, or store credit)', permission: 'refunds:write', body: z.object({ invoice: z.string(), amount: money.optional(), asset: z.string().optional(), reason: z.string().optional(), note: z.string().optional(), method: z.enum(['claim_link', 'balance']).optional(), notify: z.boolean().optional() }), handler: async ({ ctx, body }) => core.serializeRefund(await core.createRefund(ctx, { ...(body as never as object), invoiceId: String(body.invoice) } as never)) },
  { method: 'GET', path: '/refunds', tag: 'Refunds', summary: 'List refunds', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listRefunds(ctx, { ...pageParams(query), status: query.get('status') ?? undefined, invoiceId: query.get('invoice') ?? undefined }); return list({ ...page, data: page.data.map(core.serializeRefund) }, '/v1/refunds') } },
  { method: 'GET', path: '/refunds/:id', tag: 'Refunds', summary: 'Retrieve a refund', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializeRefund(await core.getRefund(ctx, params.id!)) },
  { method: 'POST', path: '/refunds/:id/cancel', tag: 'Refunds', summary: 'Cancel a refund not yet sent', permission: 'refunds:write', handler: async ({ ctx, params }) => core.serializeRefund(await core.cancelRefund(ctx, params.id!)) },
  { method: 'POST', path: '/payouts', tag: 'Payouts', summary: 'Create a payout to execute from your wallet', permission: 'payouts:write', body: z.object({ asset: z.string(), amount: z.string(), destination: z.string(), memo: z.string().optional(), description: z.string().optional() }), handler: async ({ ctx, body }) => core.serializePayout(await core.createPayout(ctx, body as never)) },
  { method: 'GET', path: '/payouts', tag: 'Payouts', summary: 'List payouts', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listPayouts(ctx, { ...pageParams(query), status: query.get('status') ?? undefined }); return list({ ...page, data: page.data.map(core.serializePayout) }, '/v1/payouts') } },
  { method: 'GET', path: '/payouts/:id', tag: 'Payouts', summary: 'Retrieve a payout', permission: 'payments:read', handler: async ({ ctx, params }) => core.serializePayout(await core.getPayout(ctx, params.id!)) },
  { method: 'POST', path: '/payouts/:id/approve', tag: 'Payouts', summary: 'Approve a payout', permission: 'payouts:write', handler: async ({ ctx, params }) => core.serializePayout(await core.approvePayout(ctx, params.id!)) },
  { method: 'POST', path: '/payouts/:id/mark_sent', tag: 'Payouts', summary: 'Record the transaction that executed the payout', permission: 'payouts:write', body: z.object({ txid: z.string() }), handler: async ({ ctx, params, body }) => core.serializePayout(await core.markPayoutSent(ctx, params.id!, String(body.txid))) },
  { method: 'POST', path: '/payouts/:id/cancel', tag: 'Payouts', summary: 'Cancel a payout', permission: 'payouts:write', handler: async ({ ctx, params }) => core.serializePayout(await core.cancelPayout(ctx, params.id!)) },

  // ───────── Events & webhooks ─────────
  { method: 'GET', path: '/events', tag: 'Events', summary: 'List events (type, object)', permission: 'payments:read', handler: async ({ ctx, query }) => { const page = await core.listEvents(ctx, { limit: query.get('limit') ? Number(query.get('limit')) : undefined, startingAfter: query.get('starting_after') ?? undefined, type: query.get('type') ?? undefined, objectId: query.get('object') ?? undefined }); return list({ ...page, data: page.data.map(core.serializeEvent) }, '/v1/events') } },
  { method: 'GET', path: '/events/:id', tag: 'Events', summary: 'Retrieve an event', permission: 'payments:read', handler: async ({ ctx, params }) => { const event = await db.event.findFirst({ where: { id: params.id, storeId: ctx.storeId, livemode: ctx.livemode } }); if (!event) throw core.notFound('event', params.id); return core.serializeEvent(event) } },
  { method: 'POST', path: '/webhook_endpoints', tag: 'Webhooks', summary: 'Create a webhook endpoint (returns the signing secret once)', permission: 'developers:write', body: z.object({ url: z.string(), enabled_events: z.array(z.string()), description: z.string().optional(), metadata }), handler: async ({ ctx, body }) => { const { endpoint, secret } = await core.createWebhookEndpoint(ctx, body as never); return { ...core.serializeWebhookEndpoint(endpoint), secret } } },
  { method: 'GET', path: '/webhook_endpoints', tag: 'Webhooks', summary: 'List webhook endpoints', permission: 'developers:write', handler: async ({ ctx }) => list({ data: (await core.listWebhookEndpoints(ctx)).map(core.serializeWebhookEndpoint), hasMore: false }, '/v1/webhook_endpoints') },
  { method: 'GET', path: '/webhook_endpoints/:id', tag: 'Webhooks', summary: 'Retrieve a webhook endpoint', permission: 'developers:write', handler: async ({ ctx, params }) => core.serializeWebhookEndpoint(await core.getWebhookEndpoint(ctx, params.id!)) },
  { method: 'POST', path: '/webhook_endpoints/:id', tag: 'Webhooks', summary: 'Update a webhook endpoint', permission: 'developers:write', body: z.object({ url: z.string().optional(), enabled_events: z.array(z.string()).optional(), description: z.string().optional(), status: z.enum(['enabled', 'disabled']).optional() }), handler: async ({ ctx, params, body }) => core.serializeWebhookEndpoint(await core.updateWebhookEndpoint(ctx, params.id!, body as never)) },
  { method: 'DELETE', path: '/webhook_endpoints/:id', tag: 'Webhooks', summary: 'Delete a webhook endpoint', permission: 'developers:write', handler: async ({ ctx, params }) => { await core.deleteWebhookEndpoint(ctx, params.id!); return { id: params.id, object: 'webhook_endpoint', deleted: true } } },

  // ───────── Configuration ─────────
  { method: 'GET', path: '/assets', tag: 'Configuration', summary: 'Assets the store accepts right now (wallets × settings)', permission: 'payments:read', handler: async ({ ctx }) => list({ data: (await core.availablePaymentAssets(ctx.storeId, ctx.livemode)).map(entry => ({ object: 'asset', code: entry.asset.code, symbol: entry.asset.symbol, name: entry.asset.name, chain: entry.asset.chain, network: entry.network, decimals: entry.asset.decimals, wallet: entry.walletId })), hasMore: false }, '/v1/assets') },
  { method: 'GET', path: '/wallets', tag: 'Configuration', summary: 'List receiving wallets', permission: 'payments:read', handler: async ({ ctx }) => list({ data: (await core.listWallets(ctx)).map(core.serializeWallet), hasMore: false }, '/v1/wallets') },
  { method: 'GET', path: '/rates', tag: 'Configuration', summary: 'Current exchange rates (median of 5 sources)', permission: 'payments:read', handler: async () => list({ data: (await core.listRates()).map(rate => ({ object: 'rate', pair: rate.id, rate: rate.rate.toString(), updated: core.unix(rate.updatedAt) })), hasMore: false }, '/v1/rates') },
  { method: 'GET', path: '/balance', tag: 'Configuration', summary: 'Amounts received per asset', permission: 'payments:read', handler: async ({ ctx }) => ({ object: 'balance', livemode: ctx.livemode, assets: await core.receivedBalances(ctx) }) },
]

/** Matches `/invoices/inv_123/cancel` against route patterns. */
export const matchRoute = (method: string, path: string): { route: Route; params: Record<string, string> } | null => {
  const segments = path.split('/').filter(Boolean)
  for (const route of ROUTES) {
    if (route.method !== method) continue
    const pattern = route.path.split('/').filter(Boolean)
    if (pattern.length !== segments.length) continue
    const params: Record<string, string> = {}
    const ok = pattern.every((part, index) => {
      if (part.startsWith(':')) {
        params[part.slice(1)] = decodeURIComponent(segments[index]!)
        return true
      }
      return part === segments[index]
    })
    if (ok) return { route, params }
  }
  return null
}
