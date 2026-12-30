import { db, type DbClient, type Invoice, type Prisma } from '@zpay/db'
import { findAsset, getChain, networkFor, type AssetDef, type Network } from '../assets'
import { buildPaymentUri } from '../chains/uri'
import { invalid, notFound, ZPayError } from '../lib/errors'
import { newId } from '../lib/ids'
import { Decimal, dec, fiatDecimals, isFiat, roundFiat, toAtomicCeil } from '../lib/money'
import { ORDER_NEWEST, paginate, type PageParams } from '../lib/pagination'
import { quoteRate } from '../rates/service'
import { audit } from './audit'
import type { Ctx } from './context'
import { adjustBalance, getBalance } from './customers'
import { emitEvent } from './events'
import { requirePermission } from './guard'
import { queueEmail } from './emails'
import { hostedInvoiceUrl, serializeInvoice } from './serialize'
import { parseStoreSettings, type StoreSettings } from './settings'
import { allocateDestination, createLightningRequest, currentEvmBlock, customAssets } from './wallets'

export type InvoiceStatus = 'open' | 'processing' | 'paid' | 'expired' | 'canceled' | 'invalid'
export type InvoiceException = 'none' | 'underpaid' | 'overpaid' | 'paid_late' | 'marked'

// ───────────────────────────── State machine (pure) ─────────────────────────────

export type StateInput = {
  status: InvoiceStatus
  exception: InvoiceException
  amountDue: Decimal
  currency: string
  toleranceBps: number
  payments: Array<{ amountFiat: Decimal; status: string }>
  now: Date
  expiresAt: Date
  monitoringUntil: Date
  paidAt: Date | null
}

export type StateOutput = {
  status: InvoiceStatus
  exception: InvoiceException
  amountPaid: Decimal
  amountConfirmed: Decimal
  paidAt: Date | null
}

/** Minimal excess considered an overpayment (ignores rounding dust). */
export const overpaymentThreshold = (due: Decimal, currency: string) => {
  const minorUnit = new Decimal(10).pow(-(isFiat(currency) ? fiatDecimals(currency) : 8))
  return Decimal.max(due.mul(0.005), minorUnit)
}

export const computeInvoiceState = (input: StateInput): StateOutput => {
  const counted = input.payments.filter(payment => payment.status === 'pending' || payment.status === 'confirmed')
  const amountPaid = counted.reduce((sum, payment) => sum.add(payment.amountFiat), new Decimal(0))
  const amountConfirmed = counted.filter(payment => payment.status === 'confirmed').reduce((sum, payment) => sum.add(payment.amountFiat), new Decimal(0))
  const threshold = input.amountDue.minus(input.amountDue.mul(input.toleranceBps).div(10_000))
  const overpaid = amountPaid.minus(input.amountDue).gt(overpaymentThreshold(input.amountDue, input.currency))
  const base = { amountPaid, amountConfirmed }
  const expired = input.now > input.expiresAt

  if (input.exception === 'marked') return { ...base, status: input.status, exception: 'marked', paidAt: input.paidAt }
  if (input.status === 'invalid') return { ...base, status: 'invalid', exception: input.exception, paidAt: input.paidAt }
  if (input.status === 'canceled') {
    return { ...base, status: 'canceled', exception: amountPaid.gt(0) ? 'paid_late' : input.exception, paidAt: input.paidAt }
  }
  if (input.status === 'paid') {
    // a confirmed payment disappeared (deep reorg): the invoice is no longer settled
    if (amountConfirmed.lt(threshold)) return { ...base, status: 'invalid', exception: 'none', paidAt: input.paidAt }
    const exception = input.exception === 'paid_late' ? 'paid_late' : overpaid ? 'overpaid' : input.exception
    return { ...base, status: 'paid', exception, paidAt: input.paidAt }
  }

  // open · processing · expired
  if (input.amountDue.lte(0) || amountConfirmed.gte(threshold)) {
    const exception: InvoiceException = expired || input.status === 'expired' ? 'paid_late' : overpaid ? 'overpaid' : 'none'
    return { ...base, status: 'paid', exception, paidAt: input.paidAt ?? input.now }
  }
  if (amountPaid.gte(threshold)) {
    if (input.now > input.monitoringUntil) return { ...base, status: 'invalid', exception: 'none', paidAt: null }
    return { ...base, status: 'processing', exception: overpaid ? 'overpaid' : 'none', paidAt: null }
  }
  return { ...base, status: expired ? 'expired' : 'open', exception: amountPaid.gt(0) ? 'underpaid' : 'none', paidAt: null }
}

// ───────────────────────────── Creation & queries ─────────────────────────────

export type LineItem = { name: string; description?: string; quantity: number; unitAmount: string; amount: string; image?: string; priceId?: string; productId?: string }

export type CreateInvoiceInput = {
  amount: string
  currency?: string
  description?: string
  orderId?: string
  metadata?: Record<string, string>
  customerId?: string | null
  customerEmail?: string
  lineItems?: LineItem[]
  allowedAssets?: string[]
  expiresInMinutes?: number
  toleranceBps?: number
  confirmations?: number | null
  redirectUrl?: string
  themeId?: string | null
  locale?: string
  billingReason?: string
  kind?: 'standard' | 'topup'
  subscriptionId?: string | null
  checkoutSessionId?: string | null
  /** settle part of the invoice from the customer's prepaid balance */
  applyCustomerBalance?: boolean
}

const RATE_SYMBOLS_ACCEPTED = new Set(['BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'LTC', 'TRX', 'XMR', 'TON', 'BNB', 'DAI'])

export const loadStoreSettings = async (client: DbClient, storeId: string): Promise<StoreSettings & { currency: string; name: string; brandColor: string }> => {
  const store = await client.store.findUniqueOrThrow({ where: { id: storeId } })
  return { ...parseStoreSettings(store.settings), currency: store.defaultCurrency, name: store.name, brandColor: store.brandColor }
}

const nextInvoiceNumber = async (client: DbClient, storeId: string, livemode: boolean) => {
  const store = await client.store.update({ where: { id: storeId }, data: { invoiceCounter: { increment: 1 } }, select: { invoiceCounter: true } })
  return `${livemode ? '' : 'TEST-'}${String(store.invoiceCounter).padStart(6, '0')}`
}

export const createInvoice = async (ctx: Ctx, input: CreateInvoiceInput, client?: DbClient): Promise<Invoice> => {
  if (ctx.actor.type !== 'system') requirePermission(ctx, 'payments:write')
  const run = async (tx: DbClient) => {
    const settings = await loadStoreSettings(tx, ctx.storeId)
    const currency = (input.currency ?? settings.currency).toUpperCase()
    if (!isFiat(currency) && !RATE_SYMBOLS_ACCEPTED.has(currency)) throw invalid('invalid_currency', `Unsupported currency ${currency}`, 'currency')
    let amount: Decimal
    try {
      amount = isFiat(currency) ? roundFiat(input.amount, currency) : dec(input.amount).toDecimalPlaces(8)
    } catch {
      throw invalid('invalid_amount', 'Amount must be a decimal string', 'amount')
    }
    if (amount.lte(0)) throw invalid('invalid_amount', 'Amount must be greater than zero', 'amount')
    if (amount.gt('100000000')) throw invalid('invalid_amount', 'Amount is too large', 'amount')
    if (input.allowedAssets?.some(code => !findAsset(code))) {
      const custom = await customAssets(ctx.storeId, ctx.livemode)
      const unknown = input.allowedAssets.find(code => !findAsset(code, custom))
      if (unknown) throw invalid('invalid_asset', `Unknown asset ${unknown}`, 'allowed_assets')
    }
    let customerEmail = input.customerEmail?.trim().toLowerCase() ?? ''
    if (input.customerId) {
      const customer = await tx.customer.findFirst({ where: { id: input.customerId, storeId: ctx.storeId, livemode: ctx.livemode } })
      if (!customer) throw notFound('customer', input.customerId)
      customerEmail ||= customer.email
    }
    const expiresInMinutes = input.expiresInMinutes ?? settings.invoiceExpirationMinutes
    if (expiresInMinutes < 1 || expiresInMinutes > 60 * 24 * 90) throw invalid('invalid_expiration', 'Expiration must be between 1 minute and 90 days', 'expires_in_minutes')
    const now = new Date()
    const expiresAt = new Date(now.getTime() + expiresInMinutes * 60_000)
    const invoice = await tx.invoice.create({
      data: {
        id: newId('invoice'),
        storeId: ctx.storeId,
        livemode: ctx.livemode,
        number: await nextInvoiceNumber(tx, ctx.storeId, ctx.livemode),
        status: 'open',
        kind: input.kind ?? 'standard',
        billingReason: input.billingReason ?? (input.kind === 'topup' ? 'topup' : 'manual'),
        currency,
        amount: amount.toFixed(),
        description: input.description?.slice(0, 500) ?? '',
        orderId: input.orderId?.slice(0, 200) ?? '',
        lineItems: (input.lineItems ?? []) as Prisma.InputJsonValue,
        metadata: input.metadata ?? {},
        customerId: input.customerId ?? null,
        customerEmail,
        subscriptionId: input.subscriptionId ?? null,
        checkoutSessionId: input.checkoutSessionId ?? null,
        allowedAssets: input.allowedAssets ?? [],
        toleranceBps: input.toleranceBps ?? settings.underpaymentToleranceBps,
        confirmationsOverride: input.confirmations ?? null,
        redirectUrl: input.redirectUrl ?? '',
        themeId: input.themeId ?? null,
        locale: input.locale ?? settings.defaultLocale,
        expiresAt,
        monitoringUntil: new Date(expiresAt.getTime() + settings.monitoringMinutes * 60_000),
      },
    })
    await emitEvent(tx, ctx, 'invoice.created', serializeInvoice(invoice))
    if (input.applyCustomerBalance && invoice.customerId && invoice.kind !== 'topup') {
      const available = await getBalance(tx, invoice.customerId, currency)
      const applied = Decimal.min(available, amount)
      if (applied.gt(0)) {
        await adjustBalance(tx, ctx, { customerId: invoice.customerId, currency, amount: applied.neg(), type: 'invoice_payment', description: `Applied to invoice ${invoice.number}`, invoiceId: invoice.id })
        await tx.invoice.update({ where: { id: invoice.id }, data: { amountFromBalance: applied.toFixed() } })
        await recomputeInvoice(tx, invoice.id)
      }
    }
    return tx.invoice.findUniqueOrThrow({ where: { id: invoice.id } })
  }
  return client ? run(client) : db.$transaction(run, { timeout: 20_000 })
}

export const getInvoice = async (ctx: Pick<Ctx, 'storeId' | 'livemode'>, id: string, client: DbClient = db) => {
  const invoice = await client.invoice.findFirst({
    where: { id, storeId: ctx.storeId, livemode: ctx.livemode },
    include: { options: { orderBy: { createdAt: 'desc' } }, payments: { orderBy: { detectedAt: 'asc' } } },
  })
  if (!invoice) throw notFound('invoice', id)
  return invoice
}

export type InvoiceFilters = PageParams & {
  status?: string[]
  exception?: string[]
  customerId?: string
  subscriptionId?: string
  createdGte?: Date
  createdLte?: Date
  query?: string
  asset?: string
}

export const invoiceWhere = (ctx: Pick<Ctx, 'storeId' | 'livemode'>, filters: InvoiceFilters): Prisma.InvoiceWhereInput => ({
  storeId: ctx.storeId,
  livemode: ctx.livemode,
  ...(filters.status?.length ? { status: { in: filters.status } } : {}),
  ...(filters.exception?.length ? { exception: { in: filters.exception } } : {}),
  ...(filters.customerId ? { customerId: filters.customerId } : {}),
  ...(filters.subscriptionId ? { subscriptionId: filters.subscriptionId } : {}),
  ...(filters.createdGte || filters.createdLte ? { createdAt: { ...(filters.createdGte ? { gte: filters.createdGte } : {}), ...(filters.createdLte ? { lte: filters.createdLte } : {}) } } : {}),
  ...(filters.asset ? { payments: { some: { asset: filters.asset } } } : {}),
  ...(filters.query
    ? {
        OR: [
          { id: filters.query },
          { number: { contains: filters.query, mode: 'insensitive' } },
          { orderId: { contains: filters.query, mode: 'insensitive' } },
          { customerEmail: { contains: filters.query, mode: 'insensitive' } },
          { description: { contains: filters.query, mode: 'insensitive' } },
          { options: { some: { address: filters.query } } },
          { payments: { some: { txid: filters.query } } },
        ],
      }
    : {}),
})

export const listInvoices = (ctx: Ctx, filters: InvoiceFilters = {}) =>
  paginate(filters, args => db.invoice.findMany({ where: invoiceWhere(ctx, filters), orderBy: ORDER_NEWEST, include: { payments: true }, ...args }))

export const updateInvoice = async (ctx: Ctx, id: string, patch: { description?: string; orderId?: string; metadata?: Record<string, string> }) => {
  requirePermission(ctx, 'payments:write')
  await getInvoice(ctx, id)
  return db.invoice.update({
    where: { id },
    data: {
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.orderId !== undefined ? { orderId: patch.orderId } : {}),
      ...(patch.metadata !== undefined ? { metadata: patch.metadata } : {}),
    },
  })
}

// ───────────────────────────── Payment options ─────────────────────────────

export type PaymentAsset = { asset: AssetDef; walletId: string; walletKind: string; chainName: string; network: Network }

/** Assets a checkout can offer: enabled wallets × store whitelist × invoice whitelist. */
export const availablePaymentAssets = async (storeId: string, livemode: boolean, allowed: string[] = []): Promise<PaymentAsset[]> => {
  const [wallets, store, custom] = await Promise.all([
    db.wallet.findMany({ where: { storeId, livemode, enabled: true, archivedAt: null }, orderBy: { createdAt: 'asc' } }),
    db.store.findUniqueOrThrow({ where: { id: storeId }, select: { settings: true } }),
    customAssets(storeId, livemode),
  ])
  const settings = parseStoreSettings(store.settings)
  const network = networkFor(livemode)
  const seen = new Set<string>()
  const out: PaymentAsset[] = []
  for (const wallet of wallets) {
    for (const code of wallet.assets) {
      if (seen.has(code)) continue
      if (settings.enabledAssets.length && !settings.enabledAssets.includes(code)) continue
      if (allowed.length && !allowed.includes(code)) continue
      const asset = findAsset(code, custom)
      if (!asset) continue
      seen.add(code)
      out.push({ asset, walletId: wallet.id, walletKind: wallet.kind, chainName: getChain(asset.chain).name, network })
    }
  }
  return out.sort((a, b) => a.asset.rank - b.asset.rank)
}

const confirmationsFor = async (client: DbClient, invoice: Pick<Invoice, 'storeId' | 'confirmationsOverride'>, walletId: string | null, chain: string, network: Network) => {
  if (invoice.confirmationsOverride !== null && invoice.confirmationsOverride !== undefined) return invoice.confirmationsOverride
  const wallet = walletId ? await client.wallet.findUnique({ where: { id: walletId }, select: { confirmations: true } }) : null
  if (wallet?.confirmations !== null && wallet?.confirmations !== undefined) return wallet.confirmations
  const settings = await loadStoreSettings(client, invoice.storeId)
  return settings.confirmations[chain] ?? getChain(chain).defaultConfirmations[network]
}

export { confirmationsFor }

/**
 * Returns the active quote for `assetCode`, creating (or refreshing an expired) one.
 * The destination address is stable across re-quotes; only the amount/rate change.
 */
export const quoteInvoice = async (storeId: string, livemode: boolean, invoiceId: string, assetCode: string) => {
  const ctx = { storeId, livemode }
  const invoice = await getInvoice(ctx, invoiceId)
  const now = new Date()
  const current = invoice.options.find(option => option.asset === assetCode && option.active)
  if (invoice.status === 'processing' || invoice.status === 'paid') {
    if (current) return current
    throw new ZPayError('invalid_request_error', 'invoice_not_payable', 'This invoice is already paid')
  }
  if (invoice.status !== 'open') throw new ZPayError('invalid_request_error', 'invoice_not_payable', `This invoice is ${invoice.status}`)
  if (invoice.expiresAt < now) throw new ZPayError('invalid_request_error', 'invoice_expired', 'This invoice has expired')
  if (current && current.quoteExpiresAt > now) return current

  const available = await availablePaymentAssets(storeId, livemode, invoice.allowedAssets)
  const choice = available.find(entry => entry.asset.code === assetCode)
  if (!choice) throw invalid('asset_unavailable', `${assetCode} is not accepted for this payment`, 'asset')

  const due = dec(invoice.amount).minus(invoice.amountFromBalance)
  const remaining = due.minus(invoice.amountPaid)
  if (remaining.lte(0)) throw new ZPayError('invalid_request_error', 'invoice_not_payable', 'Nothing left to pay')
  const settings = await loadStoreSettings(db, storeId)
  const rate = await quoteRate(choice.asset.rateSymbol, invoice.currency, { spreadPercent: settings.rateSpreadPercent, manual: settings.manualRates }, choice.asset.peg)
  const amountAtomic = toAtomicCeil(remaining.div(rate), choice.asset.decimals)
  const quoteExpiresAt = new Date(Math.min(now.getTime() + settings.rateLockMinutes * 60_000, Math.max(invoice.expiresAt.getTime(), now.getTime() + 60_000)))
  const wallet = await db.wallet.findUniqueOrThrow({ where: { id: choice.walletId } })

  return db.$transaction(
    async tx => {
      let destination: { address: string; memo: string; derivedAddressId?: string; extra: Record<string, unknown> }
      let expiresAt = quoteExpiresAt
      if (wallet.kind === 'lightning') {
        const request = await createLightningRequest(wallet, amountAtomic, `${settings.name} · invoice ${invoice.number}`, Math.max(60, Math.floor((quoteExpiresAt.getTime() - now.getTime()) / 1000)), `${invoice.id}-${Date.now()}`)
        destination = request
        expiresAt = request.expiresAt
      } else {
        // keep the address (and memo) used by an earlier quote of this invoice on the same wallet:
        // every asset of a chain shares it, scanners still match transfers per asset
        const previous = invoice.options.find(option => option.walletId === wallet.id)
        destination = previous
          ? { address: previous.address, memo: previous.memo, derivedAddressId: previous.derivedAddressId ?? undefined, extra: previous.extra as Record<string, unknown> }
          : await allocateDestination(tx, wallet, invoice, choice.network)
      }
      if (getChain(choice.asset.chain).family === 'evm' && destination.extra.startBlock === undefined) {
        const block = await currentEvmBlock(choice.asset.chain, choice.network)
        if (block) destination.extra = { ...destination.extra, startBlock: block }
      }
      const previousSameAsset = invoice.options.find(option => option.asset === assetCode)
      await tx.paymentOption.updateMany({ where: { invoiceId: invoice.id, asset: assetCode, active: true }, data: { active: false } })
      return tx.paymentOption.create({
        data: {
          id: newId('paymentOption'),
          invoiceId: invoice.id,
          asset: assetCode,
          chain: choice.asset.chain,
          network: choice.network,
          walletId: wallet.id,
          derivedAddressId: destination.derivedAddressId ?? null,
          address: destination.address,
          memo: destination.memo,
          paymentUri: buildPaymentUri({ asset: choice.asset, network: choice.network, address: destination.address, memo: destination.memo, amountAtomic, label: settings.name, message: `Invoice ${invoice.number}` }),
          amountAtomic: amountAtomic.toString(),
          amountFiat: remaining.toFixed(),
          rate: rate.toSignificantDigits(30).toFixed(),
          quoteExpiresAt: expiresAt,
          baselineAtomic: previousSameAsset?.baselineAtomic ?? 0,
          extra: destination.extra as Prisma.InputJsonValue,
        },
      })
    },
    { timeout: 20_000 },
  )
}

// ───────────────────────────── Recompute & transitions ─────────────────────────────

export type Transition = { invoiceId: string; from: InvoiceStatus; to: InvoiceStatus; exceptionFrom: InvoiceException; exceptionTo: InvoiceException }

type TransitionHandler = (client: DbClient, invoice: Invoice, transition: Transition) => Promise<void>
const handlers: TransitionHandler[] = []
/** Side effects (checkout completion, subscriptions, receipts…) register here. */
export const onInvoiceTransition = (handler: TransitionHandler) => handlers.push(handler)

/** Re-evaluates an invoice from its payments and applies the resulting transition. */
export const recomputeInvoice = async (client: DbClient, invoiceId: string, now = new Date()): Promise<Transition | null> => {
  const invoice = await client.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { payments: true } })
  const next = computeInvoiceState({
    status: invoice.status as InvoiceStatus,
    exception: invoice.exception as InvoiceException,
    amountDue: dec(invoice.amount).minus(invoice.amountFromBalance),
    currency: invoice.currency,
    toleranceBps: invoice.toleranceBps,
    payments: invoice.payments.map(payment => ({ amountFiat: dec(payment.amountFiat), status: payment.status })),
    now,
    expiresAt: invoice.expiresAt,
    monitoringUntil: invoice.monitoringUntil,
    paidAt: invoice.paidAt,
  })
  const changed =
    next.status !== invoice.status ||
    next.exception !== invoice.exception ||
    !next.amountPaid.eq(invoice.amountPaid) ||
    !next.amountConfirmed.eq(invoice.amountConfirmed)
  if (!changed) return null
  const updated = await client.invoice.update({
    where: { id: invoiceId },
    data: {
      status: next.status,
      exception: next.exception,
      amountPaid: next.amountPaid.toDecimalPlaces(8).toFixed(),
      amountConfirmed: next.amountConfirmed.toDecimalPlaces(8).toFixed(),
      paidAt: next.paidAt,
      ...(next.status === 'invalid' && invoice.status !== 'invalid' ? { invalidatedAt: now } : {}),
    },
  })
  const transition: Transition = {
    invoiceId,
    from: invoice.status as InvoiceStatus,
    to: next.status,
    exceptionFrom: invoice.exception as InvoiceException,
    exceptionTo: next.exception,
  }
  const ctx = { storeId: invoice.storeId, livemode: invoice.livemode }
  const payload = serializeInvoice(updated)
  if (transition.from !== transition.to) {
    const statusEvent = ({ processing: 'invoice.processing', paid: 'invoice.paid', expired: 'invoice.expired', invalid: 'invoice.invalid', canceled: 'invoice.canceled' } as const)[transition.to as 'processing']
    if (statusEvent) await emitEvent(client, ctx, statusEvent, payload)
  }
  if (transition.exceptionTo !== transition.exceptionFrom || (transition.exceptionTo === 'underpaid' && !next.amountPaid.eq(invoice.amountPaid))) {
    const exceptionEvent = ({ underpaid: 'invoice.underpaid', overpaid: 'invoice.overpaid', paid_late: 'invoice.paid_late' } as const)[transition.exceptionTo as 'underpaid']
    if (exceptionEvent) await emitEvent(client, ctx, exceptionEvent, payload)
  }
  for (const handler of handlers) await handler(client, updated, transition)
  return transition
}

// ───────────────────────────── Manual actions ─────────────────────────────

/** Emails the hosted payment page to the customer ("Send invoice"); also used to resend a reminder. */
export const sendInvoiceEmail = async (ctx: Ctx, id: string, to?: string) => {
  requirePermission(ctx, 'payments:write')
  const invoice = await getInvoice(ctx, id)
  if (invoice.status !== 'open') throw invalid('invoice_not_open', `Only open invoices can be sent (this one is ${invoice.status})`)
  const email = (to ?? invoice.customerEmail ?? '').trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw invalid('invalid_email', 'Add the customer email first', 'email')
  const settings = await loadStoreSettings(db, ctx.storeId)
  const due = dec(invoice.amount).minus(invoice.amountPaid).minus(invoice.amountFromBalance)
  return db.$transaction(async tx => {
    const updated = invoice.customerEmail ? invoice : await tx.invoice.update({ where: { id }, data: { customerEmail: email } })
    await queueEmail(
      email,
      {
        subject: `Payment request from ${settings.name} · ${invoice.number}`,
        heading: `${due.toFixed()} ${invoice.currency} due to ${settings.name}`,
        paragraphs: [
          ...(invoice.description ? [invoice.description] : []),
          `Invoice ${invoice.number}. Pay with the cryptocurrency of your choice before ${invoice.expiresAt.toUTCString()}.`,
        ],
        action: { label: 'Pay now', url: hostedInvoiceUrl(invoice.id) },
        brandColor: settings.brandColor,
        brandName: settings.name,
      },
      tx,
    )
    await audit(ctx, 'invoice.sent', { type: 'invoice', id }, { to: email }, tx)
    return updated
  })
}

export const cancelInvoice = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'payments:write')
  const invoice = await getInvoice(ctx, id)
  if (invoice.status !== 'open') throw invalid('invoice_not_cancelable', `Only open invoices can be canceled (this one is ${invoice.status})`)
  if (dec(invoice.amountPaid).gt(0)) throw invalid('invoice_has_payments', 'This invoice already received a payment: refund it instead')
  return db.$transaction(async tx => {
    const updated = await tx.invoice.update({ where: { id }, data: { status: 'canceled', canceledAt: new Date() } })
    await tx.paymentOption.updateMany({ where: { invoiceId: id }, data: { active: false } })
    if (invoice.amountFromBalance && dec(invoice.amountFromBalance).gt(0) && invoice.customerId) {
      await adjustBalance(tx, ctx, { customerId: invoice.customerId, currency: invoice.currency, amount: invoice.amountFromBalance, type: 'refund_credit', description: `Invoice ${invoice.number} canceled`, invoiceId: id })
    }
    await emitEvent(tx, ctx, 'invoice.canceled', serializeInvoice(updated))
    await audit(ctx, 'invoice.canceled', { type: 'invoice', id }, {}, tx)
    return updated
  })
}

export const markInvoice = async (ctx: Ctx, id: string, status: 'paid' | 'invalid', reason: string) => {
  requirePermission(ctx, 'payments:write')
  const invoice = await getInvoice(ctx, id)
  if (!reason.trim()) throw invalid('reason_required', 'Explain why you change the status', 'reason')
  if (invoice.status === status) throw invalid('same_status', `The invoice is already ${status}`)
  return db.$transaction(async tx => {
    const updated = await tx.invoice.update({
      where: { id },
      data: { status, exception: 'marked', markedReason: reason.trim(), ...(status === 'paid' ? { paidAt: invoice.paidAt ?? new Date() } : { invalidatedAt: new Date() }) },
    })
    const transition: Transition = { invoiceId: id, from: invoice.status as InvoiceStatus, to: status, exceptionFrom: invoice.exception as InvoiceException, exceptionTo: 'marked' }
    await emitEvent(tx, ctx, 'invoice.marked', serializeInvoice(updated))
    if (status === 'paid') await emitEvent(tx, ctx, 'invoice.paid', serializeInvoice(updated))
    for (const handler of handlers) await handler(tx, updated, transition)
    await audit(ctx, 'invoice.marked', { type: 'invoice', id }, { status, reason }, tx)
    return updated
  })
}

/** Worker: expire open invoices and invalidate never-confirmed ones. */
export const processInvoiceDeadlines = async (now = new Date()) => {
  const due = await db.invoice.findMany({
    where: { OR: [{ status: 'open', expiresAt: { lt: now } }, { status: 'processing', monitoringUntil: { lt: now } }] },
    select: { id: true },
    take: 500,
  })
  let changed = 0
  for (const { id } of due) {
    const transition = await db.$transaction(tx => recomputeInvoice(tx, id, now))
    if (transition) changed++
  }
  return changed
}
