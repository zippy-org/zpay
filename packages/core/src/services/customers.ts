import { db, type DbClient, type Prisma } from '@zpay/db'
import { sha256Hex } from '../lib/encryption'
import { invalid, notFound } from '../lib/errors'
import { newId, newToken } from '../lib/ids'
import { Decimal, dec, roundFiat, type DecimalLike } from '../lib/money'
import { ORDER_NEWEST, paginate, type PageParams } from '../lib/pagination'
import { audit } from './audit'
import type { Ctx } from './context'
import { appUrl } from './emails'
import { emitEvent } from './events'
import { requirePermission } from './guard'
import { serializeBalanceTransaction, serializeCustomer } from './serialize'

export type CustomerInput = { email?: string; name?: string; phone?: string; address?: Record<string, string> | null; metadata?: Record<string, string> }

const cleanEmail = (email?: string) => {
  const value = (email ?? '').trim().toLowerCase()
  if (value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) throw invalid('invalid_email', 'Invalid email address', 'email')
  return value
}

export const createCustomer = async (ctx: Ctx, input: CustomerInput, client: DbClient = db) => {
  requirePermission(ctx, 'customers:write')
  const customer = await client.customer.create({
    data: {
      id: newId('customer'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      email: cleanEmail(input.email),
      name: input.name?.trim() ?? '',
      phone: input.phone?.trim() ?? '',
      address: (input.address ?? undefined) as Prisma.InputJsonValue | undefined,
      metadata: input.metadata ?? {},
    },
  })
  await emitEvent(client, ctx, 'customer.created', serializeCustomer(customer))
  return customer
}

export const getCustomer = async (ctx: Ctx, id: string, client: DbClient = db) => {
  const customer = await client.customer.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode }, include: { balances: true } })
  if (!customer) throw notFound('customer', id)
  return customer
}

export const listCustomers = (ctx: Ctx, params: PageParams & { email?: string; query?: string } = {}) =>
  paginate(params, args =>
    db.customer.findMany({
      where: {
        storeId: ctx.storeId,
        livemode: ctx.livemode,
        deletedAt: null,
        ...(params.email ? { email: params.email.toLowerCase() } : {}),
        ...(params.query
          ? { OR: [{ email: { contains: params.query, mode: 'insensitive' } }, { name: { contains: params.query, mode: 'insensitive' } }, { id: params.query }] }
          : {}),
      },
      include: { balances: true },
      orderBy: ORDER_NEWEST,
      ...args,
    }),
  )

export const updateCustomer = async (ctx: Ctx, id: string, input: CustomerInput) => {
  requirePermission(ctx, 'customers:write')
  await getCustomer(ctx, id)
  const customer = await db.customer.update({
    where: { id },
    data: {
      ...(input.email !== undefined ? { email: cleanEmail(input.email) } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
      ...(input.address !== undefined ? { address: (input.address ?? undefined) as Prisma.InputJsonValue | undefined } : {}),
      ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
    },
    include: { balances: true },
  })
  await emitEvent(db, ctx, 'customer.updated', serializeCustomer(customer))
  return customer
}

export const deleteCustomer = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'customers:write')
  const customer = await getCustomer(ctx, id)
  await db.customer.update({ where: { id }, data: { deletedAt: new Date() } })
  await emitEvent(db, ctx, 'customer.deleted', { ...serializeCustomer(customer), deleted: true })
}

/** Finds the customer by email (case-insensitive) or creates it — used by checkouts. */
export const findOrCreateCustomer = async (client: DbClient, ctx: Ctx, input: { email: string; name?: string; phone?: string; address?: Record<string, string> | null }) => {
  const email = cleanEmail(input.email)
  if (!email) throw invalid('email_required', 'An email is required', 'email')
  const existing = await client.customer.findFirst({ where: { storeId: ctx.storeId, livemode: ctx.livemode, email, deletedAt: null } })
  if (existing) {
    if ((input.name && !existing.name) || (input.address && !existing.address)) {
      return client.customer.update({
        where: { id: existing.id },
        data: { ...(input.name && !existing.name ? { name: input.name } : {}), ...(input.address && !existing.address ? { address: input.address } : {}) },
      })
    }
    return existing
  }
  const customer = await client.customer.create({
    data: { id: newId('customer'), storeId: ctx.storeId, livemode: ctx.livemode, email, name: input.name ?? '', phone: input.phone ?? '', address: (input.address ?? undefined) as Prisma.InputJsonValue | undefined },
  })
  await emitEvent(client, ctx, 'customer.created', serializeCustomer(customer))
  return customer
}

export const getBalance = async (client: DbClient, customerId: string, currency: string): Promise<Decimal> => {
  const balance = await client.customerBalance.findUnique({ where: { customerId_currency: { customerId, currency } } })
  return dec(balance?.amount)
}

/**
 * Credits (positive) or debits (negative) a customer balance. Debits never make the
 * balance negative. Uses a conditional update so concurrent debits cannot overspend.
 */
export const adjustBalance = async (
  client: DbClient,
  ctx: Pick<Ctx, 'storeId' | 'livemode'>,
  input: { customerId: string; currency: string; amount: DecimalLike; type: string; description?: string; invoiceId?: string },
) => {
  const amount = roundFiat(input.amount, input.currency)
  if (amount.isZero()) return null
  const currency = input.currency.toUpperCase()
  await client.customerBalance.upsert({
    where: { customerId_currency: { customerId: input.customerId, currency } },
    create: { id: newId('balance'), customerId: input.customerId, currency, amount: 0 },
    update: {},
  })
  if (amount.isNegative()) {
    const debited = await client.customerBalance.updateMany({
      where: { customerId: input.customerId, currency, amount: { gte: amount.abs().toFixed() } },
      data: { amount: { decrement: amount.abs().toFixed() } },
    })
    if (debited.count !== 1) throw invalid('insufficient_balance', 'The customer balance is insufficient')
  } else {
    await client.customerBalance.update({ where: { customerId_currency: { customerId: input.customerId, currency } }, data: { amount: { increment: amount.toFixed() } } })
  }
  const after = await getBalance(client, input.customerId, currency)
  const entry = await client.balanceTransaction.create({
    data: {
      id: newId('balanceTransaction'),
      customerId: input.customerId,
      currency,
      amount: amount.toFixed(),
      balanceAfter: after.toFixed(),
      type: input.type,
      description: input.description ?? '',
      invoiceId: input.invoiceId,
    },
  })
  await emitEvent(client, ctx, 'customer.balance_changed', { ...serializeBalanceTransaction(entry), object: 'customer_balance_transaction' })
  return entry
}

/** Manual adjustment from the dashboard/API. */
export const adjustCustomerBalance = async (ctx: Ctx, customerId: string, input: { currency: string; amount: string; description?: string }) => {
  requirePermission(ctx, 'customers:write')
  await getCustomer(ctx, customerId)
  const entry = await db.$transaction(tx => adjustBalance(tx, ctx, { customerId, currency: input.currency, amount: input.amount, type: 'adjustment', description: input.description }))
  await audit(ctx, 'customer.balance_adjusted', { type: 'customer', id: customerId }, input)
  return entry
}

export const listBalanceTransactions = async (ctx: Ctx, customerId: string, params: PageParams = {}) => {
  await getCustomer(ctx, customerId)
  return paginate(params, args => db.balanceTransaction.findMany({ where: { customerId }, orderBy: ORDER_NEWEST, ...args }))
}

// ───────────── Customer portal ─────────────

export const createPortalSession = async (ctx: Ctx, customerId: string, returnUrl = '') => {
  requirePermission(ctx, 'customers:write')
  await getCustomer(ctx, customerId)
  const token = newToken()
  await db.portalSession.create({
    data: { id: sha256Hex(token), storeId: ctx.storeId, livemode: ctx.livemode, customerId, returnUrl, expiresAt: new Date(Date.now() + 24 * 3_600_000) },
  })
  return { url: appUrl(`/portal/${token}`), expiresAt: new Date(Date.now() + 24 * 3_600_000) }
}

export const getPortalSession = async (token: string) => {
  const session = await db.portalSession.findUnique({ where: { id: sha256Hex(token) } })
  if (!session || session.expiresAt < new Date()) throw invalid('portal_expired', 'This link has expired. Ask the merchant for a new one.')
  return session
}
