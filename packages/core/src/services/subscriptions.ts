import { db, type CheckoutSession, type Customer, type DbClient, type Invoice, type Subscription } from '@zpay/db'
import { invalid, notFound } from '../lib/errors'
import { newId } from '../lib/ids'
import { Decimal, dec, roundFiat } from '../lib/money'
import { ORDER_NEWEST, paginate, type PageParams } from '../lib/pagination'
import { audit } from './audit'
import { discountFor, getPrice } from './catalog'
import type { SessionLineItem } from './checkout'
import { completeCheckoutSession } from './checkout'
import type { Ctx } from './context'
import { adjustBalance, getBalance } from './customers'
import { appUrl, queueEmail } from './emails'
import { emitEvent } from './events'
import { requirePermission } from './guard'
import { createInvoice, loadStoreSettings } from './invoices'
import { hostedInvoiceUrl, serializeSubscription } from './serialize'

export const addInterval = (date: Date, interval: string, count = 1): Date => {
  const next = new Date(date)
  switch (interval) {
    case 'day':
      next.setUTCDate(next.getUTCDate() + count)
      break
    case 'week':
      next.setUTCDate(next.getUTCDate() + 7 * count)
      break
    case 'month': {
      const day = next.getUTCDate()
      next.setUTCDate(1)
      next.setUTCMonth(next.getUTCMonth() + count)
      // clamp Jan 31 → Feb 28/29 like Stripe
      const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()
      next.setUTCDate(Math.min(day, lastDay))
      break
    }
    case 'year':
      next.setUTCFullYear(next.getUTCFullYear() + count)
      break
    default:
      throw new Error(`Unknown interval ${interval}`)
  }
  return next
}

const DAY = 86_400_000

type SubPatch = Partial<Pick<Subscription, 'status' | 'currentPeriodStart' | 'currentPeriodEnd' | 'trialStart' | 'canceledAt' | 'endedAt' | 'cancellationReason' | 'nextActionAt' | 'pausedAt' | 'cancelAtPeriodEnd'>>

const periodAmount = async (client: DbClient, subscription: Subscription) => {
  let amount = dec(subscription.unitAmount).mul(subscription.quantity)
  if (subscription.couponId && (subscription.discountCyclesLeft === null || subscription.discountCyclesLeft > 0)) {
    const coupon = await client.coupon.findUnique({ where: { id: subscription.couponId } })
    if (coupon?.valid) amount = amount.minus(discountFor(coupon, amount, subscription.currency))
  }
  return roundFiat(Decimal.max(amount, 0), subscription.currency)
}

/** Next instant the scheduler must look at this subscription. */
export const nextActionFor = (subscription: Pick<Subscription, 'status' | 'currentPeriodEnd' | 'graceDays' | 'trialEnd' | 'cancelAtPeriodEnd'>, leadDays: number): Date | null => {
  if (['canceled', 'paused', 'incomplete', 'unpaid'].includes(subscription.status)) return null
  if (subscription.status === 'past_due') return new Date(subscription.currentPeriodEnd.getTime() + subscription.graceDays * DAY)
  if (subscription.cancelAtPeriodEnd) return subscription.currentPeriodEnd
  const renewal = new Date(subscription.currentPeriodEnd.getTime() - leadDays * DAY)
  if (subscription.status === 'trialing' && subscription.trialEnd) {
    const trialWarning = new Date(subscription.trialEnd.getTime() - 3 * DAY)
    if (trialWarning > new Date() && trialWarning < renewal) return trialWarning
  }
  return renewal
}

// ───────────── Creation ─────────────

export const createSubscriptionFromCheckout = async (tx: DbClient, ctx: Pick<Ctx, 'storeId' | 'livemode'>, session: CheckoutSession, customer: Customer) => {
  const item = (session.lineItems as unknown as SessionLineItem[]).find(line => line.recurring)
  if (!item?.recurring || !item.priceId || !item.unitAmount) throw invalid('invalid_subscription', 'Subscription checkouts need a recurring price')
  const settings = await loadStoreSettings(tx, ctx.storeId)
  const now = new Date()
  const trialDays = item.recurring.trialDays
  const promo = session.promotionCodeId ? await tx.promotionCode.findUnique({ where: { id: session.promotionCodeId }, include: { coupon: true } }) : null
  const subscriptionMetadata = (session.metadata as Record<string, string>).subscription_metadata
  const subscription = await tx.subscription.create({
    data: {
      id: newId('subscription'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      customerId: customer.id,
      status: trialDays > 0 ? 'trialing' : 'incomplete',
      priceId: item.priceId,
      productId: item.productId!,
      quantity: item.quantity,
      currency: session.currency,
      unitAmount: item.unitAmount,
      interval: item.recurring.interval,
      intervalCount: item.recurring.intervalCount,
      currentPeriodStart: now,
      currentPeriodEnd: trialDays > 0 ? new Date(now.getTime() + trialDays * DAY) : addInterval(now, item.recurring.interval, item.recurring.intervalCount),
      trialStart: trialDays > 0 ? now : null,
      trialEnd: trialDays > 0 ? new Date(now.getTime() + trialDays * DAY) : null,
      graceDays: settings.subscriptionGraceDays,
      couponId: promo?.coupon.id ?? null,
      discountCyclesLeft: promo ? (promo.coupon.duration === 'once' ? 1 : promo.coupon.duration === 'repeating' ? promo.coupon.durationInCycles : null) : null,
      metadata: subscriptionMetadata ? JSON.parse(subscriptionMetadata) : {},
    },
  })
  await tx.checkoutSession.update({ where: { id: session.id }, data: { subscriptionId: subscription.id, customerId: customer.id } })
  await emitEvent(tx, ctx, 'subscription.created', serializeSubscription(subscription))
  if (trialDays > 0) {
    await tx.subscription.update({ where: { id: subscription.id }, data: { nextActionAt: nextActionFor(subscription, settings.renewalLeadDays) } })
    await completeCheckoutSession(tx, session.id, { subscriptionId: subscription.id })
    return { invoice: null, subscription, completed: true }
  }
  const invoice = await createInvoice(
    { ...ctx, actor: { type: 'system' } },
    {
      amount: session.amountTotal.toString(),
      currency: session.currency,
      description: `${item.name} · first period`,
      customerId: customer.id,
      customerEmail: customer.email,
      lineItems: [{ name: item.name, quantity: item.quantity, unitAmount: item.unitAmount, amount: item.amount, priceId: item.priceId, productId: item.productId ?? undefined, image: item.image }],
      allowedAssets: session.allowedAssets,
      subscriptionId: subscription.id,
      checkoutSessionId: session.id,
      billingReason: 'subscription_create',
      redirectUrl: session.successUrl,
      themeId: session.themeId,
      locale: session.locale,
      applyCustomerBalance: true,
    },
    tx,
  )
  await tx.subscription.update({ where: { id: subscription.id }, data: { latestInvoiceId: invoice.id } })
  await tx.checkoutSession.update({ where: { id: session.id }, data: { invoiceId: invoice.id } })
  return { invoice, subscription, completed: false }
}

export type CreateSubscriptionInput = {
  customerId: string
  priceId: string
  quantity?: number
  trialDays?: number
  couponId?: string
  collectionMethod?: 'charge_balance_then_invoice' | 'send_invoice'
  metadata?: Record<string, string>
  allowedAssets?: string[]
}

/** API/dashboard creation: the first invoice is emailed to the customer. */
export const createSubscription = async (ctx: Ctx, input: CreateSubscriptionInput) => {
  requirePermission(ctx, 'subscriptions:write')
  const price = await getPrice(ctx, input.priceId)
  if (price.type !== 'recurring' || !price.unitAmount) throw invalid('price_not_recurring', 'Choose a recurring price with a fixed amount', 'price')
  const customer = await db.customer.findFirst({ where: { id: input.customerId, storeId: ctx.storeId, livemode: ctx.livemode, deletedAt: null } })
  if (!customer) throw notFound('customer', input.customerId)
  const coupon = input.couponId ? await db.coupon.findFirst({ where: { id: input.couponId, storeId: ctx.storeId, livemode: ctx.livemode, valid: true } }) : null
  if (input.couponId && !coupon) throw notFound('coupon', input.couponId)
  const settings = await loadStoreSettings(db, ctx.storeId)
  const trialDays = input.trialDays ?? price.trialDays
  const now = new Date()
  const result = await db.$transaction(
    async tx => {
      const subscription = await tx.subscription.create({
        data: {
          id: newId('subscription'),
          storeId: ctx.storeId,
          livemode: ctx.livemode,
          customerId: customer.id,
          status: trialDays > 0 ? 'trialing' : 'incomplete',
          priceId: price.id,
          productId: price.productId,
          quantity: input.quantity ?? 1,
          currency: price.currency,
          unitAmount: price.unitAmount!,
          interval: price.interval!,
          intervalCount: price.intervalCount,
          currentPeriodStart: now,
          currentPeriodEnd: trialDays > 0 ? new Date(now.getTime() + trialDays * DAY) : addInterval(now, price.interval!, price.intervalCount),
          trialStart: trialDays > 0 ? now : null,
          trialEnd: trialDays > 0 ? new Date(now.getTime() + trialDays * DAY) : null,
          graceDays: settings.subscriptionGraceDays,
          collectionMethod: input.collectionMethod ?? 'charge_balance_then_invoice',
          couponId: coupon?.id ?? null,
          discountCyclesLeft: coupon ? (coupon.duration === 'once' ? 1 : coupon.duration === 'repeating' ? coupon.durationInCycles : null) : null,
          metadata: input.metadata ?? {},
        },
      })
      await emitEvent(tx, ctx, 'subscription.created', serializeSubscription(subscription))
      if (trialDays > 0) {
        return tx.subscription.update({ where: { id: subscription.id }, data: { nextActionAt: nextActionFor(subscription, settings.renewalLeadDays) } })
      }
      const invoice = await issuePeriodInvoice(tx, subscription, 'subscription_create', input.allowedAssets)
      return tx.subscription.update({ where: { id: subscription.id }, data: { latestInvoiceId: invoice.id } })
    },
    { timeout: 30_000 },
  )
  await audit(ctx, 'subscription.created', { type: 'subscription', id: result.id })
  return result
}

/** Creates the invoice of a period, settling it from the prepaid balance when possible. */
const issuePeriodInvoice = async (tx: DbClient, subscription: Subscription, reason: 'subscription_create' | 'subscription_cycle', allowedAssets: string[] = []) => {
  const product = await tx.product.findUnique({ where: { id: subscription.productId } })
  const amount = await periodAmount(tx, subscription)
  const settings = await loadStoreSettings(tx, subscription.storeId)
  const ctx = { storeId: subscription.storeId, livemode: subscription.livemode, actor: { type: 'system' as const } }
  const customer = await tx.customer.findUniqueOrThrow({ where: { id: subscription.customerId } })
  const periodEnd = reason === 'subscription_cycle' ? addInterval(subscription.currentPeriodEnd, subscription.interval, subscription.intervalCount) : subscription.currentPeriodEnd
  const invoice = await createInvoice(
    ctx,
    {
      amount: amount.toFixed(),
      currency: subscription.currency,
      description: `${product?.name ?? 'Subscription'} · until ${periodEnd.toISOString().slice(0, 10)}`,
      customerId: customer.id,
      customerEmail: customer.email,
      lineItems: [{ name: product?.name ?? 'Subscription', quantity: subscription.quantity, unitAmount: dec(subscription.unitAmount).toFixed(), amount: amount.toFixed(), priceId: subscription.priceId, productId: subscription.productId }],
      subscriptionId: subscription.id,
      billingReason: reason,
      allowedAssets,
      // renewal invoices stay payable until the end of the grace period
      expiresInMinutes: reason === 'subscription_cycle' ? Math.max(60, Math.round((subscription.currentPeriodEnd.getTime() + subscription.graceDays * DAY - Date.now()) / 60_000)) : undefined,
      applyCustomerBalance: subscription.collectionMethod === 'charge_balance_then_invoice',
    },
    tx,
  )
  const fresh = await tx.invoice.findUniqueOrThrow({ where: { id: invoice.id } })
  if (fresh.status !== 'paid' && customer.email) {
    await queueEmail(
      customer.email,
      {
        subject: reason === 'subscription_create' ? `Complete your subscription to ${settings.name}` : `Your ${settings.name} subscription renews soon`,
        heading: reason === 'subscription_create' ? 'Activate your subscription' : 'Renewal payment due',
        paragraphs: [
          `${product?.name ?? 'Your subscription'}: ${dec(fresh.amount).minus(fresh.amountFromBalance).toFixed()} ${fresh.currency}.`,
          'Pay with the crypto of your choice. Tip: top up your balance from your account page and future renewals are paid automatically.',
        ],
        action: { label: 'Pay now', url: hostedInvoiceUrl(fresh.id) },
        brandColor: settings.brandColor,
        brandName: settings.name,
      },
      tx,
    )
  }
  return fresh
}

// ───────────── Lifecycle hooks ─────────────

/** An invoice of the subscription got paid: activate or extend the period. */
export const onSubscriptionInvoicePaid = async (tx: DbClient, invoice: Invoice) => {
  if (!invoice.subscriptionId) return
  const subscription = await tx.subscription.findUnique({ where: { id: invoice.subscriptionId } })
  if (!subscription) return
  // a first invoice paid late revives a subscription that expired while incomplete
  if (subscription.status === 'canceled' && subscription.cancellationReason !== 'incomplete_expired') return
  const settings = await loadStoreSettings(tx, subscription.storeId)
  const ctx = { storeId: subscription.storeId, livemode: subscription.livemode }
  let data: SubPatch
  if (invoice.billingReason === 'subscription_create') {
    const start = new Date()
    data = { status: 'active', currentPeriodStart: start, currentPeriodEnd: addInterval(start, subscription.interval, subscription.intervalCount) }
  } else {
    // renewals keep the original anchor even when paid during the grace period
    const start = subscription.currentPeriodEnd
    data = { status: 'active', currentPeriodStart: start, currentPeriodEnd: addInterval(start, subscription.interval, subscription.intervalCount), trialStart: subscription.trialStart }
  }
  const next = { ...subscription, ...data } as Subscription
  const updated = await tx.subscription.update({
    where: { id: subscription.id },
    data: {
      ...data,
      latestInvoiceId: invoice.id,
      lastReminderAt: null,
      discountCyclesLeft: subscription.discountCyclesLeft !== null && subscription.discountCyclesLeft > 0 ? subscription.discountCyclesLeft - 1 : subscription.discountCyclesLeft,
      nextActionAt: nextActionFor(next, settings.renewalLeadDays),
    },
  })
  await emitEvent(tx, ctx, invoice.billingReason === 'subscription_create' ? 'subscription.updated' : 'subscription.renewed', serializeSubscription(updated))
  if (invoice.checkoutSessionId) await completeCheckoutSession(tx, invoice.checkoutSessionId, { subscriptionId: subscription.id })
}

/** Scheduler tick: renewals, reminders, past-due and cancellations. */
export const processSubscriptions = async (now = new Date()) => {
  const due = await db.subscription.findMany({ where: { nextActionAt: { lte: now }, status: { in: ['trialing', 'active', 'past_due'] } }, take: 200 })
  let processed = 0
  for (const subscription of due) {
    await db.$transaction(tx => processOne(tx, subscription, now), { timeout: 30_000 })
    processed++
  }
  return processed
}

const processOne = async (tx: DbClient, subscription: Subscription, now: Date) => {
  const settings = await loadStoreSettings(tx, subscription.storeId)
  const ctx = { storeId: subscription.storeId, livemode: subscription.livemode }
  const save = async (data: SubPatch, event?: Parameters<typeof emitEvent>[2]) => {
    const merged = { ...subscription, ...data } as Subscription
    const updated = await tx.subscription.update({ where: { id: subscription.id }, data: { ...data, nextActionAt: data.nextActionAt !== undefined ? data.nextActionAt : nextActionFor(merged, settings.renewalLeadDays) } })
    if (event) await emitEvent(tx, ctx, event, serializeSubscription(updated))
    return updated
  }

  if (subscription.cancelAtPeriodEnd && now >= subscription.currentPeriodEnd) {
    await save({ status: 'canceled', canceledAt: subscription.canceledAt ?? now, endedAt: now, nextActionAt: null }, 'subscription.canceled')
    return
  }
  if (subscription.status === 'trialing' && subscription.trialEnd && now < subscription.trialEnd && subscription.trialEnd.getTime() - now.getTime() <= 3 * DAY) {
    const meta = subscription.metadata as Record<string, unknown>
    if (!meta.__trialWarned) {
      await tx.subscription.update({ where: { id: subscription.id }, data: { metadata: { ...meta, __trialWarned: true } } })
      await emitEvent(tx, ctx, 'subscription.trial_will_end', serializeSubscription(subscription))
    }
  }
  const latest = subscription.latestInvoiceId ? await tx.invoice.findUnique({ where: { id: subscription.latestInvoiceId } }) : null
  const latestCoversNextPeriod = latest?.billingReason === 'subscription_cycle' && latest.createdAt >= new Date(subscription.currentPeriodEnd.getTime() - (settings.renewalLeadDays + 1) * DAY)

  if (subscription.status === 'past_due' && now >= new Date(subscription.currentPeriodEnd.getTime() + subscription.graceDays * DAY)) {
    if (latest && latest.status === 'open') await tx.invoice.update({ where: { id: latest.id }, data: { status: 'canceled', canceledAt: now } })
    await save({ status: 'canceled', canceledAt: now, endedAt: now, cancellationReason: 'payment_failed', nextActionAt: null }, 'subscription.canceled')
    return
  }
  if (now >= subscription.currentPeriodEnd && subscription.status !== 'past_due' && !(latestCoversNextPeriod && latest?.status === 'paid')) {
    await save({ status: 'past_due' }, 'subscription.past_due')
    return
  }
  if (!latestCoversNextPeriod) {
    const invoice = await issuePeriodInvoice(tx, subscription, 'subscription_cycle')
    await tx.subscription.update({ where: { id: subscription.id }, data: { latestInvoiceId: invoice.id, lastReminderAt: now } })
    if (invoice.status !== 'paid') await emitEvent(tx, ctx, 'subscription.payment_reminder', serializeSubscription(subscription))
    // a paid renewal already advanced the period through onSubscriptionInvoicePaid
    const fresh = await tx.subscription.findUniqueOrThrow({ where: { id: subscription.id } })
    await tx.subscription.update({ where: { id: subscription.id }, data: { nextActionAt: invoice.status === 'paid' ? nextActionFor(fresh, settings.renewalLeadDays) : new Date(now.getTime() + DAY) } })
    return
  }
  // renewal invoice open: daily reminder until paid, then the past-due path
  if (latest && latest.status === 'open' && (!subscription.lastReminderAt || now.getTime() - subscription.lastReminderAt.getTime() >= DAY)) {
    const customer = await tx.customer.findUnique({ where: { id: subscription.customerId } })
    if (customer?.email) {
      await queueEmail(
        customer.email,
        {
          subject: `Reminder: your ${settings.name} subscription payment`,
          heading: 'Your renewal is waiting',
          paragraphs: [`Pay ${dec(latest.amount).minus(latest.amountFromBalance).toFixed()} ${latest.currency} before ${subscription.currentPeriodEnd.toISOString().slice(0, 10)} to keep your access.`],
          action: { label: 'Pay now', url: hostedInvoiceUrl(latest.id) },
          brandColor: settings.brandColor,
          brandName: settings.name,
        },
        tx,
      )
    }
    await tx.subscription.update({ where: { id: subscription.id }, data: { lastReminderAt: now } })
    await emitEvent(tx, ctx, 'subscription.payment_reminder', serializeSubscription(subscription))
  }
  const nextCheck = new Date(Math.min(now.getTime() + DAY, subscription.currentPeriodEnd.getTime() + (subscription.status === 'past_due' ? subscription.graceDays * DAY : 0)))
  await tx.subscription.update({ where: { id: subscription.id }, data: { nextActionAt: nextCheck > now ? nextCheck : new Date(now.getTime() + 3_600_000) } })
}

// ───────────── Management ─────────────

export const getSubscription = async (ctx: Pick<Ctx, 'storeId' | 'livemode'>, id: string) => {
  const subscription = await db.subscription.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!subscription) throw notFound('subscription', id)
  return subscription
}

export const listSubscriptions = (ctx: Ctx, params: PageParams & { status?: string[]; customerId?: string; priceId?: string } = {}) =>
  paginate(params, args =>
    db.subscription.findMany({
      where: {
        storeId: ctx.storeId,
        livemode: ctx.livemode,
        ...(params.status?.length ? { status: { in: params.status } } : {}),
        ...(params.customerId ? { customerId: params.customerId } : {}),
        ...(params.priceId ? { priceId: params.priceId } : {}),
      },
      orderBy: ORDER_NEWEST,
      ...args,
    }),
  )

export const cancelSubscription = async (ctx: Ctx, id: string, input: { atPeriodEnd?: boolean; reason?: string } = {}) => {
  if (ctx.actor.type !== 'public') requirePermission(ctx, 'subscriptions:write')
  const subscription = await getSubscription(ctx, id)
  if (subscription.status === 'canceled') throw invalid('already_canceled', 'This subscription is already canceled')
  return db.$transaction(async tx => {
    if (input.atPeriodEnd && ['active', 'trialing'].includes(subscription.status)) {
      const updated = await tx.subscription.update({
        where: { id },
        data: { cancelAtPeriodEnd: true, canceledAt: new Date(), cancellationReason: input.reason ?? 'requested', nextActionAt: subscription.currentPeriodEnd },
      })
      await emitEvent(tx, ctx, 'subscription.updated', serializeSubscription(updated))
      return updated
    }
    const now = new Date()
    if (subscription.latestInvoiceId) await tx.invoice.updateMany({ where: { id: subscription.latestInvoiceId, status: 'open' }, data: { status: 'canceled', canceledAt: now } })
    const updated = await tx.subscription.update({ where: { id }, data: { status: 'canceled', canceledAt: now, endedAt: now, cancellationReason: input.reason ?? 'requested', nextActionAt: null } })
    await emitEvent(tx, ctx, 'subscription.canceled', serializeSubscription(updated))
    return updated
  })
}

export const resumeSubscription = async (ctx: Ctx, id: string) => {
  if (ctx.actor.type !== 'public') requirePermission(ctx, 'subscriptions:write')
  const subscription = await getSubscription(ctx, id)
  const settings = await loadStoreSettings(db, ctx.storeId)
  if (subscription.status === 'paused') {
    const now = new Date()
    const resumed = { ...subscription, status: 'active', pausedAt: null, currentPeriodStart: now, currentPeriodEnd: now }
    const updated = await db.subscription.update({ where: { id }, data: { status: 'active', pausedAt: null, currentPeriodStart: now, currentPeriodEnd: now, nextActionAt: nextActionFor(resumed as Subscription, settings.renewalLeadDays) } })
    await emitEvent(db, ctx, 'subscription.updated', serializeSubscription(updated))
    return updated
  }
  if (!subscription.cancelAtPeriodEnd) throw invalid('not_scheduled', 'This subscription is not scheduled for cancellation')
  const updated = await db.subscription.update({ where: { id }, data: { cancelAtPeriodEnd: false, canceledAt: null, cancellationReason: '', nextActionAt: nextActionFor({ ...subscription, cancelAtPeriodEnd: false }, settings.renewalLeadDays) } })
  await emitEvent(db, ctx, 'subscription.updated', serializeSubscription(updated))
  return updated
}

export const pauseSubscription = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'subscriptions:write')
  const subscription = await getSubscription(ctx, id)
  if (!['active', 'trialing', 'past_due'].includes(subscription.status)) throw invalid('not_pausable', `A ${subscription.status} subscription cannot be paused`)
  const updated = await db.subscription.update({ where: { id }, data: { status: 'paused', pausedAt: new Date(), nextActionAt: null } })
  await emitEvent(db, ctx, 'subscription.updated', serializeSubscription(updated))
  return updated
}

/** Plan change: unused time of the current period is credited, the new period starts now. */
export const changeSubscriptionPrice = async (ctx: Ctx, id: string, input: { priceId: string; quantity?: number; prorate?: boolean }) => {
  requirePermission(ctx, 'subscriptions:write')
  const subscription = await getSubscription(ctx, id)
  if (!['active', 'trialing', 'past_due'].includes(subscription.status)) throw invalid('not_changeable', `A ${subscription.status} subscription cannot change plan`)
  const price = await getPrice(ctx, input.priceId)
  if (price.type !== 'recurring' || !price.unitAmount) throw invalid('price_not_recurring', 'Choose a recurring price', 'price')
  if (price.currency !== subscription.currency) throw invalid('currency_mismatch', 'The new price must use the same currency', 'price')
  return db.$transaction(
    async tx => {
      const now = new Date()
      if ((input.prorate ?? true) && subscription.status === 'active') {
        const total = subscription.currentPeriodEnd.getTime() - subscription.currentPeriodStart.getTime()
        const unused = Math.max(0, subscription.currentPeriodEnd.getTime() - now.getTime())
        const credit = roundFiat(dec(subscription.unitAmount).mul(subscription.quantity).mul(unused).div(total || 1), subscription.currency)
        if (credit.gt(0)) await adjustBalance(tx, ctx, { customerId: subscription.customerId, currency: subscription.currency, amount: credit, type: 'proration', description: 'Unused time on previous plan' })
      }
      const updated = await tx.subscription.update({
        where: { id },
        data: {
          priceId: price.id,
          productId: price.productId,
          unitAmount: price.unitAmount!,
          quantity: input.quantity ?? subscription.quantity,
          interval: price.interval!,
          intervalCount: price.intervalCount,
          status: subscription.status === 'trialing' ? 'trialing' : 'incomplete',
          currentPeriodStart: now,
          currentPeriodEnd: subscription.status === 'trialing' ? subscription.currentPeriodEnd : addInterval(now, price.interval!, price.intervalCount),
        },
      })
      if (subscription.status !== 'trialing') {
        const invoice = await issuePeriodInvoice(tx, updated, 'subscription_create')
        await tx.subscription.update({ where: { id }, data: { latestInvoiceId: invoice.id } })
      }
      await emitEvent(tx, ctx, 'subscription.updated', serializeSubscription(updated))
      await audit(ctx, 'subscription.price_changed', { type: 'subscription', id }, { priceId: price.id }, tx)
      return tx.subscription.findUniqueOrThrow({ where: { id } })
    },
    { timeout: 30_000 },
  )
}

/** Top-up invoice so a customer can prepay future renewals (portal "Add funds"). */
export const createTopUpInvoice = async (ctx: Pick<Ctx, 'storeId' | 'livemode'>, customerId: string, amount: string, currency: string, redirectUrl = '') => {
  const customer = await db.customer.findFirst({ where: { id: customerId, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!customer) throw notFound('customer', customerId)
  return createInvoice(
    { ...ctx, actor: { type: 'system' } },
    { amount, currency, kind: 'topup', description: 'Account balance top-up', customerId, customerEmail: customer.email, redirectUrl },
  )
}

export const customerBalanceIn = (customerId: string, currency: string) => getBalance(db, customerId, currency)

export const portalLink = (token: string) => appUrl(`/portal/${token}`)
