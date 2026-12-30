import { z } from 'zod'
import { db, type CheckoutSession, type DbClient, type Prisma } from '@zpay/db'
import { invalid, notFound, ZPayError } from '../lib/errors'
import { newId, randomBase62 } from '../lib/ids'
import { Decimal, dec, isFiat, roundFiat } from '../lib/money'
import { ORDER_NEWEST, paginate, type PageParams } from '../lib/pagination'
import { audit } from './audit'
import { discountFor, getPrice, redeemPromotionCode, resolvePromotionCode } from './catalog'
import type { Ctx } from './context'
import { publicCtx } from './context'
import { findOrCreateCustomer } from './customers'
import { emitEvent } from './events'
import { requirePermission } from './guard'
import { availablePaymentAssets, createInvoice, getInvoice, loadStoreSettings, quoteInvoice } from './invoices'
import { serializeCheckoutSession, serializePaymentLink } from './serialize'
import { resolveTheme } from './themes'

export type SessionLineItem = {
  id: string
  priceId: string | null
  productId: string | null
  name: string
  description: string
  image: string
  unitAmount: string | null
  customAmount?: { minimum?: string; maximum?: string; preset?: string } | null
  quantity: number
  adjustableQuantity?: { enabled: boolean; minimum: number; maximum: number } | null
  recurring?: { interval: string; intervalCount: number; trialDays: number } | null
  amount: string
}

export const collectSchema = z
  .object({
    email: z.boolean().default(true),
    name: z.boolean().default(false),
    phone: z.boolean().default(false),
    address: z.enum(['none', 'billing', 'shipping']).default('none'),
    terms: z.boolean().default(false),
    customFields: z
      .array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,40}$/), label: z.string().min(1).max(80), type: z.enum(['text', 'number', 'dropdown']).default('text'), required: z.boolean().default(false), options: z.array(z.string()).default([]) }))
      .max(5)
      .default([]),
  })
  .default({})
export type CollectConfig = z.infer<typeof collectSchema>

export type LineItemInput = {
  price?: string
  priceData?: {
    currency: string
    unitAmount: string
    productData: { name: string; description?: string; images?: string[] }
    recurring?: { interval: 'day' | 'week' | 'month' | 'year'; intervalCount?: number }
  }
  quantity?: number
  adjustableQuantity?: { enabled: boolean; minimum?: number; maximum?: number }
}

export type CreateSessionInput = {
  mode?: 'payment' | 'subscription'
  lineItems: LineItemInput[]
  successUrl?: string
  cancelUrl?: string
  customerId?: string
  customerEmail?: string
  clientReferenceId?: string
  metadata?: Record<string, string>
  allowPromotionCodes?: boolean
  promotionCode?: string
  allowedAssets?: string[]
  themeId?: string | null
  locale?: string
  expiresInMinutes?: number
  collect?: Partial<CollectConfig>
  paymentLinkId?: string
  subscriptionData?: { trialDays?: number; metadata?: Record<string, string> }
  /** publishable keys may only reference existing prices */
  restrictToPrices?: boolean
}

const validateUrl = (value: string | undefined, param: string) => {
  if (!value) return ''
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error()
    return value
  } catch {
    throw invalid('invalid_url', `${param} must be an http(s) URL`, param)
  }
}

const resolveLineItems = async (ctx: Pick<Ctx, 'storeId' | 'livemode'>, inputs: LineItemInput[], restrictToPrices: boolean, client: DbClient): Promise<SessionLineItem[]> => {
  if (!inputs.length) throw invalid('line_items_required', 'Add at least one line item', 'line_items')
  if (inputs.length > 50) throw invalid('too_many_line_items', 'At most 50 line items', 'line_items')
  const out: SessionLineItem[] = []
  for (const [index, input] of inputs.entries()) {
    const quantity = input.quantity ?? 1
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) throw invalid('invalid_quantity', 'Quantity must be 1-10000', `line_items[${index}][quantity]`)
    const adjustable = input.adjustableQuantity?.enabled ? { enabled: true, minimum: input.adjustableQuantity.minimum ?? 1, maximum: input.adjustableQuantity.maximum ?? 99 } : null
    if (input.price) {
      const price = await getPrice(ctx, input.price, client)
      if (!price.active || !price.product.active) throw invalid('price_inactive', `Price ${price.id} is not active`, `line_items[${index}][price]`)
      const unit = price.unitAmount ? dec(price.unitAmount) : null
      out.push({
        id: `li_${randomBase62(16)}`,
        priceId: price.id,
        productId: price.productId,
        name: price.product.name,
        description: price.product.description,
        image: price.product.images[0] ?? '',
        unitAmount: unit?.toFixed() ?? null,
        customAmount: (price.customUnitAmount as SessionLineItem['customAmount']) ?? null,
        quantity: unit ? quantity : 1,
        adjustableQuantity: unit ? adjustable : null,
        recurring: price.type === 'recurring' ? { interval: price.interval!, intervalCount: price.intervalCount, trialDays: price.trialDays } : null,
        amount: unit ? unit.mul(quantity).toFixed() : '0',
        ...({ currency: price.currency } as object),
      })
    } else if (input.priceData) {
      if (restrictToPrices) throw invalid('price_data_forbidden', 'Publishable keys can only use existing prices', `line_items[${index}][price_data]`)
      const currency = input.priceData.currency.toUpperCase()
      const unit = roundFiat(input.priceData.unitAmount, currency)
      if (unit.lte(0)) throw invalid('invalid_amount', 'Amount must be positive', `line_items[${index}][price_data][unit_amount]`)
      out.push({
        id: `li_${randomBase62(16)}`,
        priceId: null,
        productId: null,
        name: input.priceData.productData.name,
        description: input.priceData.productData.description ?? '',
        image: input.priceData.productData.images?.[0] ?? '',
        unitAmount: unit.toFixed(),
        quantity,
        adjustableQuantity: adjustable,
        recurring: input.priceData.recurring ? { interval: input.priceData.recurring.interval, intervalCount: input.priceData.recurring.intervalCount ?? 1, trialDays: 0 } : null,
        amount: unit.mul(quantity).toFixed(),
        ...({ currency } as object),
      })
    } else {
      throw invalid('price_required', 'Each line item needs price or price_data', `line_items[${index}]`)
    }
  }
  return out
}

const currencyOf = (item: SessionLineItem) => (item as unknown as { currency: string }).currency

export const computeTotals = (items: SessionLineItem[], currency: string, coupon?: { percentOff: Prisma.Decimal | null; amountOff: Prisma.Decimal | null } | null) => {
  const subtotal = items.reduce((sum, item) => sum.add(item.amount), new Decimal(0))
  const discount = coupon ? discountFor(coupon, subtotal, currency) : new Decimal(0)
  const total = Decimal.max(subtotal.minus(discount), 0)
  return { subtotal: roundFiat(subtotal, currency), discount, total: roundFiat(total, currency) }
}

export const createCheckoutSession = async (ctx: Ctx, input: CreateSessionInput, client?: DbClient): Promise<CheckoutSession> => {
  if (ctx.actor.type !== 'system' && ctx.actor.type !== 'public') requirePermission(ctx, 'payments:write')
  const run = async (tx: DbClient) => {
    const items = await resolveLineItems(ctx, input.lineItems, input.restrictToPrices ?? false, tx)
    const currencies = new Set(items.map(currencyOf))
    if (currencies.size > 1) throw invalid('mixed_currencies', 'All line items must use the same currency', 'line_items')
    const currency = [...currencies][0]!
    const recurring = items.filter(item => item.recurring)
    const mode = input.mode ?? (recurring.length ? 'subscription' : 'payment')
    if (mode === 'subscription' && recurring.length !== 1) throw invalid('invalid_subscription', 'Subscription checkouts need exactly one recurring price', 'line_items')
    if (mode === 'payment' && recurring.length) throw invalid('invalid_mode', 'Use mode=subscription for recurring prices', 'mode')
    if (input.customerId) {
      const customer = await tx.customer.findFirst({ where: { id: input.customerId, storeId: ctx.storeId, livemode: ctx.livemode } })
      if (!customer) throw notFound('customer', input.customerId)
    }
    const settings = await loadStoreSettings(tx, ctx.storeId)
    let promotionCodeId: string | null = null
    let coupon = null
    const preliminary = computeTotals(items, currency)
    if (input.promotionCode) {
      const promo = await resolvePromotionCode(ctx, input.promotionCode, { currency, subtotal: preliminary.subtotal, customerEmail: input.customerEmail }, tx)
      promotionCodeId = promo.id
      coupon = promo.coupon
    }
    const totals = computeTotals(items, currency, coupon)
    const collect = collectSchema.parse({ email: true, ...(input.collect ?? {}) })
    if (input.subscriptionData?.trialDays && recurring[0]?.recurring) recurring[0].recurring.trialDays = input.subscriptionData.trialDays
    const session = await tx.checkoutSession.create({
      data: {
        id: `cs_${ctx.livemode ? 'live' : 'test'}_${randomBase62(32)}`,
        storeId: ctx.storeId,
        livemode: ctx.livemode,
        status: 'open',
        mode,
        currency,
        lineItems: items as unknown as Prisma.InputJsonValue,
        amountSubtotal: totals.subtotal.toFixed(),
        amountDiscount: totals.discount.toFixed(),
        amountTotal: totals.total.toFixed(),
        customerId: input.customerId ?? null,
        customerEmail: input.customerEmail?.trim().toLowerCase() ?? '',
        collect,
        successUrl: validateUrl(input.successUrl, 'success_url'),
        cancelUrl: validateUrl(input.cancelUrl, 'cancel_url'),
        paymentLinkId: input.paymentLinkId ?? null,
        promotionCodeId,
        allowPromotionCodes: input.allowPromotionCodes ?? false,
        allowedAssets: input.allowedAssets ?? [],
        themeId: input.themeId ?? null,
        locale: input.locale ?? settings.defaultLocale,
        clientReferenceId: input.clientReferenceId?.slice(0, 200) ?? '',
        metadata: { ...(input.metadata ?? {}), ...(input.subscriptionData?.metadata ? { subscription_metadata: JSON.stringify(input.subscriptionData.metadata) } : {}) },
        expiresAt: new Date(Date.now() + (input.expiresInMinutes ?? 24 * 60) * 60_000),
      },
    })
    return session
  }
  return client ? run(client) : db.$transaction(run, { timeout: 20_000 })
}

export const getCheckoutSession = async (ctx: Pick<Ctx, 'storeId' | 'livemode'>, id: string) => {
  const session = await db.checkoutSession.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!session) throw notFound('checkout session', id)
  return session
}

export const listCheckoutSessions = (ctx: Ctx, params: PageParams & { status?: string; paymentLinkId?: string } = {}) =>
  paginate(params, args =>
    db.checkoutSession.findMany({
      where: { storeId: ctx.storeId, livemode: ctx.livemode, ...(params.status ? { status: params.status } : {}), ...(params.paymentLinkId ? { paymentLinkId: params.paymentLinkId } : {}) },
      orderBy: ORDER_NEWEST,
      ...args,
    }),
  )

export const expireCheckoutSession = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'payments:write')
  const session = await getCheckoutSession(ctx, id)
  if (session.status !== 'open') throw invalid('session_not_open', 'Only open sessions can be expired')
  return db.$transaction(async tx => {
    const updated = await tx.checkoutSession.update({ where: { id }, data: { status: 'expired', expiresAt: new Date() } })
    await emitEvent(tx, ctx, 'checkout.session.expired', serializeCheckoutSession(updated))
    return updated
  })
}

// ───────────── Public (hosted checkout) ─────────────

const findSession = async (id: string) => {
  const session = await db.checkoutSession.findUnique({ where: { id } })
  if (!session) throw notFound('checkout session', id)
  return session
}

/** Everything the hosted page needs to render, without secrets. */
export const getPublicCheckout = async (id: string) => {
  const session = await findSession(id)
  const store = await db.store.findUniqueOrThrow({ where: { id: session.storeId } })
  const theme = await resolveTheme(session.storeId, session.themeId)
  const assets = await availablePaymentAssets(session.storeId, session.livemode, session.allowedAssets)
  const invoice = session.invoiceId ? await getInvoice({ storeId: session.storeId, livemode: session.livemode }, session.invoiceId) : null
  const settings = await loadStoreSettings(db, session.storeId)
  return { session, store, theme, assets, invoice, settings }
}

export const updatePublicCheckout = async (
  id: string,
  patch: {
    email?: string
    name?: string
    phone?: string
    address?: Record<string, string> | null
    customFields?: Record<string, string>
    quantities?: Record<string, number>
    customAmounts?: Record<string, string>
    promotionCode?: string | null
  },
) => {
  const session = await findSession(id)
  if (session.status !== 'open' || session.expiresAt < new Date()) throw new ZPayError('invalid_request_error', 'session_closed', 'This checkout is no longer available')
  if (session.invoiceId) {
    const invoice = await db.invoice.findUnique({ where: { id: session.invoiceId } })
    if (invoice && ['processing', 'paid'].includes(invoice.status)) throw new ZPayError('invalid_request_error', 'session_locked', 'Payment already received')
  }
  const items = (session.lineItems as unknown as SessionLineItem[]).map(item => ({ ...item }))
  for (const item of items) {
    const quantity = patch.quantities?.[item.id]
    if (quantity !== undefined && item.adjustableQuantity?.enabled && item.unitAmount) {
      if (!Number.isInteger(quantity) || quantity < item.adjustableQuantity.minimum || quantity > item.adjustableQuantity.maximum) {
        throw invalid('invalid_quantity', `Quantity must be between ${item.adjustableQuantity.minimum} and ${item.adjustableQuantity.maximum}`, 'quantity')
      }
      item.quantity = quantity
      item.amount = dec(item.unitAmount).mul(quantity).toFixed()
    }
    const custom = patch.customAmounts?.[item.id]
    if (custom !== undefined && item.customAmount !== undefined && item.customAmount !== null) {
      let value: Decimal
      try {
        value = roundFiat(custom, session.currency)
      } catch {
        throw invalid('invalid_amount', 'Enter a valid amount', 'custom_amount')
      }
      const min = item.customAmount.minimum ? dec(item.customAmount.minimum) : new Decimal(isFiat(session.currency) ? '0.50' : '0')
      if (value.lt(min) || value.lte(0)) throw invalid('amount_too_low', `The minimum is ${min.toFixed()} ${session.currency}`, 'custom_amount')
      if (item.customAmount.maximum && value.gt(item.customAmount.maximum)) throw invalid('amount_too_high', `The maximum is ${item.customAmount.maximum} ${session.currency}`, 'custom_amount')
      item.unitAmount = value.toFixed()
      item.amount = value.toFixed()
    }
  }
  const ctx = { storeId: session.storeId, livemode: session.livemode }
  const email = patch.email !== undefined ? patch.email.trim().toLowerCase() : session.customerEmail
  let promotionCodeId = session.promotionCodeId
  let coupon = promotionCodeId ? (await db.promotionCode.findUnique({ where: { id: promotionCodeId }, include: { coupon: true } }))?.coupon ?? null : null
  if (patch.promotionCode !== undefined) {
    if (patch.promotionCode === null || patch.promotionCode === '') {
      promotionCodeId = null
      coupon = null
    } else {
      if (!session.allowPromotionCodes) throw invalid('promotion_codes_disabled', 'Promotion codes are not accepted here', 'promotion_code')
      const promo = await resolvePromotionCode(ctx, patch.promotionCode, { currency: session.currency, subtotal: computeTotals(items, session.currency).subtotal, customerEmail: email })
      promotionCodeId = promo.id
      coupon = promo.coupon
    }
  }
  const totals = computeTotals(items, session.currency, coupon)
  const details = { ...(session.customerDetails as Record<string, unknown>) }
  if (patch.name !== undefined) details.name = patch.name.trim().slice(0, 120)
  if (patch.phone !== undefined) details.phone = patch.phone.trim().slice(0, 40)
  if (patch.address !== undefined) details.address = patch.address
  if (patch.customFields !== undefined) details.customFields = Object.fromEntries(Object.entries(patch.customFields).map(([key, value]) => [key, String(value).slice(0, 255)]))
  return db.checkoutSession.update({
    where: { id },
    data: {
      lineItems: items as unknown as Prisma.InputJsonValue,
      amountSubtotal: totals.subtotal.toFixed(),
      amountDiscount: totals.discount.toFixed(),
      amountTotal: totals.total.toFixed(),
      customerEmail: email,
      customerDetails: details as Prisma.InputJsonValue,
      promotionCodeId,
    },
  })
}

/**
 * Locks the cart and creates the invoice (and the subscription in subscription mode),
 * then returns a quote for the chosen asset. Free trials complete immediately.
 */
export const confirmPublicCheckout = async (id: string, input: { asset?: string; termsAccepted?: boolean }) => {
  const session = await findSession(id)
  const ctx = publicCtx(session.storeId, session.livemode)
  if (session.status === 'complete') return { session, invoice: null, option: null }
  if (session.status !== 'open' || session.expiresAt < new Date()) throw new ZPayError('invalid_request_error', 'session_closed', 'This checkout is no longer available')
  const collect = collectSchema.parse(session.collect)
  const details = session.customerDetails as { name?: string; phone?: string; address?: Record<string, string>; customFields?: Record<string, string> }
  const settings = await loadStoreSettings(db, session.storeId)
  if ((collect.email || settings.requireEmail || session.mode === 'subscription') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(session.customerEmail)) throw invalid('email_required', 'Enter your email', 'email')
  if (collect.name && !details.name) throw invalid('name_required', 'Enter your name', 'name')
  if (collect.phone && !details.phone) throw invalid('phone_required', 'Enter your phone number', 'phone')
  if (collect.address !== 'none' && !details.address?.line1) throw invalid('address_required', 'Enter your address', 'address')
  for (const field of collect.customFields) if (field.required && !details.customFields?.[field.key]) throw invalid('field_required', `${field.label} is required`, field.key)
  if (collect.terms && !input.termsAccepted) throw invalid('terms_required', 'Accept the terms to continue', 'terms')
  const items = session.lineItems as unknown as SessionLineItem[]
  if (items.some(item => item.unitAmount === null)) throw invalid('amount_required', 'Enter an amount', 'custom_amount')

  // reuse a still-payable invoice (customer switching asset or reloading)
  if (session.invoiceId) {
    const existing = await getInvoice(ctx, session.invoiceId)
    if (existing.status === 'open' && existing.expiresAt > new Date()) {
      const option = input.asset ? await quoteInvoice(session.storeId, session.livemode, existing.id, input.asset) : null
      return { session, invoice: existing, option }
    }
    if (['processing', 'paid'].includes(existing.status)) return { session, invoice: existing, option: null }
  }

  const result = await db.$transaction(
    async tx => {
      const customer = session.customerEmail
        ? await findOrCreateCustomer(tx, ctx, { email: session.customerEmail, name: details.name, phone: details.phone, address: details.address ?? null })
        : session.customerId
          ? await tx.customer.findUnique({ where: { id: session.customerId } })
          : null
      const lineItems = items.map(item => ({ name: item.name, description: item.description, quantity: item.quantity, unitAmount: item.unitAmount!, amount: item.amount, image: item.image, priceId: item.priceId ?? undefined, productId: item.productId ?? undefined }))
      if (session.mode === 'subscription') {
        const { createSubscriptionFromCheckout } = await import('./subscriptions')
        const outcome = await createSubscriptionFromCheckout(tx, ctx, session, customer!)
        return outcome
      }
      const invoice = await createInvoice(
        { ...ctx, actor: { type: 'system' } },
        {
          amount: session.amountTotal.toString(),
          currency: session.currency,
          description: items.length === 1 ? items[0]!.name : `${items.length} items`,
          customerId: customer?.id ?? null,
          customerEmail: session.customerEmail,
          lineItems,
          allowedAssets: session.allowedAssets,
          checkoutSessionId: session.id,
          billingReason: 'checkout',
          redirectUrl: session.successUrl,
          themeId: session.themeId,
          locale: session.locale,
          metadata: { ...(session.metadata as Record<string, string>), ...(session.clientReferenceId ? { client_reference_id: session.clientReferenceId } : {}) },
        },
        tx,
      )
      await tx.checkoutSession.update({ where: { id: session.id }, data: { invoiceId: invoice.id, customerId: customer?.id ?? null } })
      return { invoice, subscription: null, completed: false }
    },
    { timeout: 30_000 },
  )
  const fresh = await findSession(id)
  if (!result.invoice) return { session: fresh, invoice: null, option: null }
  const option = input.asset && result.invoice.status === 'open' ? await quoteInvoice(session.storeId, session.livemode, result.invoice.id, input.asset) : null
  return { session: fresh, invoice: await getInvoice(ctx, result.invoice.id), option }
}

/** Called once the session's invoice is paid (or a free trial starts). */
export const completeCheckoutSession = async (client: DbClient, sessionId: string, extra: { subscriptionId?: string } = {}) => {
  const session = await client.checkoutSession.findUnique({ where: { id: sessionId } })
  if (!session || session.status === 'complete') return
  const updated = await client.checkoutSession.update({
    where: { id: sessionId },
    data: { status: 'complete', completedAt: new Date(), ...(extra.subscriptionId ? { subscriptionId: extra.subscriptionId } : {}) },
  })
  if (session.promotionCodeId) await redeemPromotionCode(client, session.promotionCodeId)
  if (session.paymentLinkId) await client.paymentLink.update({ where: { id: session.paymentLinkId }, data: { timesRedeemed: { increment: 1 } } })
  await emitEvent(client, { storeId: session.storeId, livemode: session.livemode }, 'checkout.session.completed', serializeCheckoutSession(updated))
}

export const expireStaleSessions = async (now = new Date()) => {
  const stale = await db.checkoutSession.findMany({ where: { status: 'open', expiresAt: { lt: now } }, take: 500 })
  for (const session of stale) {
    if (session.invoiceId) {
      const invoice = await db.invoice.findUnique({ where: { id: session.invoiceId }, select: { status: true } })
      if (invoice && ['processing', 'paid'].includes(invoice.status)) continue
    }
    await db.$transaction(async tx => {
      const updated = await tx.checkoutSession.update({ where: { id: session.id }, data: { status: 'expired' } })
      await emitEvent(tx, { storeId: session.storeId, livemode: session.livemode }, 'checkout.session.expired', serializeCheckoutSession(updated))
    })
  }
  return stale.length
}

// ───────────── Payment links ─────────────

export type PaymentLinkInput = {
  name?: string
  lineItems: Array<{ price: string; quantity?: number; adjustableQuantity?: { enabled: boolean; minimum?: number; maximum?: number } }>
  allowPromotionCodes?: boolean
  afterCompletion?: { type: 'hosted' | 'redirect'; url?: string; message?: string }
  collect?: Partial<CollectConfig>
  allowedAssets?: string[]
  themeId?: string | null
  maxRedemptions?: number | null
  metadata?: Record<string, string>
  active?: boolean
}

const validatePaymentLink = async (ctx: Ctx, input: Pick<PaymentLinkInput, 'lineItems' | 'afterCompletion'>) => {
  if (!input.lineItems.length) throw invalid('line_items_required', 'Add at least one product', 'line_items')
  const prices = await Promise.all(input.lineItems.map(item => getPrice(ctx, item.price)))
  if (new Set(prices.map(price => price.currency)).size > 1) throw invalid('mixed_currencies', 'All prices must use the same currency', 'line_items')
  if (prices.filter(price => price.type === 'recurring').length > 1) throw invalid('invalid_subscription', 'Only one recurring price per link', 'line_items')
  if (prices.some(price => price.type === 'recurring') && prices.length > 1) throw invalid('invalid_subscription', 'Subscription links contain a single price', 'line_items')
  if (input.afterCompletion?.type === 'redirect') validateUrl(input.afterCompletion.url, 'after_completion.url')
}

export const createPaymentLink = async (ctx: Ctx, input: PaymentLinkInput) => {
  requirePermission(ctx, 'catalog:write')
  await validatePaymentLink(ctx, input)
  const link = await db.paymentLink.create({
    data: {
      id: newId('paymentLink'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      slug: `${ctx.livemode ? '' : 'test_'}${randomBase62(14)}`,
      name: input.name ?? '',
      lineItems: input.lineItems as unknown as Prisma.InputJsonValue,
      allowPromotionCodes: input.allowPromotionCodes ?? false,
      afterCompletion: (input.afterCompletion ?? { type: 'hosted' }) as Prisma.InputJsonValue,
      collect: collectSchema.parse(input.collect ?? {}),
      allowedAssets: input.allowedAssets ?? [],
      themeId: input.themeId ?? null,
      maxRedemptions: input.maxRedemptions ?? null,
      metadata: input.metadata ?? {},
      active: input.active ?? true,
    },
  })
  await emitEvent(db, ctx, 'payment_link.created', serializePaymentLink(link))
  await audit(ctx, 'payment_link.created', { type: 'payment_link', id: link.id })
  return link
}

export const getPaymentLink = async (ctx: Ctx, id: string) => {
  const link = await db.paymentLink.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!link) throw notFound('payment link', id)
  return link
}

export const listPaymentLinks = (ctx: Ctx, params: PageParams & { active?: boolean } = {}) =>
  paginate(params, args =>
    db.paymentLink.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode, ...(params.active !== undefined ? { active: params.active } : {}) }, orderBy: ORDER_NEWEST, ...args }),
  )

export const updatePaymentLink = async (ctx: Ctx, id: string, patch: Partial<PaymentLinkInput>) => {
  requirePermission(ctx, 'catalog:write')
  const current = await getPaymentLink(ctx, id)
  if (patch.lineItems || patch.afterCompletion) await validatePaymentLink(ctx, { lineItems: patch.lineItems ?? (current.lineItems as unknown as PaymentLinkInput['lineItems']), afterCompletion: patch.afterCompletion })
  const link = await db.paymentLink.update({
    where: { id },
    data: {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.lineItems ? { lineItems: patch.lineItems as unknown as Prisma.InputJsonValue } : {}),
      ...(patch.allowPromotionCodes !== undefined ? { allowPromotionCodes: patch.allowPromotionCodes } : {}),
      ...(patch.afterCompletion ? { afterCompletion: patch.afterCompletion as Prisma.InputJsonValue } : {}),
      ...(patch.collect ? { collect: collectSchema.parse(patch.collect) } : {}),
      ...(patch.allowedAssets ? { allowedAssets: patch.allowedAssets } : {}),
      ...(patch.themeId !== undefined ? { themeId: patch.themeId } : {}),
      ...(patch.maxRedemptions !== undefined ? { maxRedemptions: patch.maxRedemptions } : {}),
      ...(patch.metadata ? { metadata: patch.metadata } : {}),
      ...(patch.active !== undefined ? { active: patch.active } : {}),
    },
  })
  await emitEvent(db, ctx, 'payment_link.updated', serializePaymentLink(link))
  return link
}

/** Visiting /l/:slug opens a fresh checkout session. */
export const openPaymentLink = async (slug: string) => {
  const link = await db.paymentLink.findUnique({ where: { slug } })
  if (!link || !link.active) throw notFound('payment link', slug)
  if (link.maxRedemptions !== null && link.timesRedeemed >= link.maxRedemptions) throw new ZPayError('invalid_request_error', 'link_exhausted', 'This link is no longer available')
  const ctx = publicCtx(link.storeId, link.livemode)
  const after = link.afterCompletion as { type: string; url?: string }
  const lineItems = link.lineItems as unknown as PaymentLinkInput['lineItems']
  return createCheckoutSession(ctx, {
    lineItems: lineItems.map(item => ({ price: item.price, quantity: item.quantity ?? 1, adjustableQuantity: item.adjustableQuantity })),
    allowPromotionCodes: link.allowPromotionCodes,
    collect: link.collect as Partial<CollectConfig>,
    allowedAssets: link.allowedAssets,
    themeId: link.themeId,
    paymentLinkId: link.id,
    successUrl: after.type === 'redirect' ? after.url : undefined,
    metadata: link.metadata as Record<string, string>,
    restrictToPrices: true,
  })
}
