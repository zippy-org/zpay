import { db, type DbClient, type Invoice } from '@zpay/db'
import { findAsset, getChain, networkFor, type Network } from '../assets'
import { isValidAddress } from '../chains/derivation'
import { invalid, notFound, ZPayError } from '../lib/errors'
import { newId, newToken } from '../lib/ids'
import { Decimal, dec, roundFiat, toAtomic } from '../lib/money'
import { ORDER_NEWEST, paginate, type PageParams } from '../lib/pagination'
import { quoteRate } from '../rates/service'
import { audit } from './audit'
import type { Ctx } from './context'
import { adjustBalance } from './customers'
import { queueEmail } from './emails'
import { emitEvent } from './events'
import { requirePermission } from './guard'
import { getInvoice, loadStoreSettings } from './invoices'
import { refundClaimUrl, serializePayout, serializeRefund } from './serialize'
import { customAssets } from './wallets'

/** Fiat amount still refundable on an invoice. */
export const refundableAmount = async (client: DbClient, invoice: Pick<Invoice, 'id' | 'amountPaid' | 'amountFromBalance'>) => {
  const refunds = await client.refund.findMany({ where: { invoiceId: invoice.id, status: { notIn: ['canceled', 'failed'] } } })
  const used = refunds.reduce((sum, refund) => sum.add(refund.amount), new Decimal(0))
  return dec(invoice.amountPaid).add(invoice.amountFromBalance).minus(used)
}

const mainAsset = async (client: DbClient, invoiceId: string) => {
  const payments = await client.payment.findMany({ where: { invoiceId, status: 'confirmed' }, orderBy: { amountFiat: 'desc' }, take: 1 })
  return payments[0]?.asset ?? null
}

/** Creates a claim-link refund (used by the API and by the overpayment policy). */
export const createRefundInternal = async (
  client: DbClient,
  invoice: Invoice,
  input: { amount: string; asset?: string; reason?: string; note?: string; notify?: boolean },
) => {
  const settings = await loadStoreSettings(client, invoice.storeId)
  const asset = input.asset ?? (await mainAsset(client, invoice.id)) ?? 'USDT_TRON'
  const token = newToken(24)
  const refund = await client.refund.create({
    data: {
      id: newId('refund'),
      storeId: invoice.storeId,
      livemode: invoice.livemode,
      invoiceId: invoice.id,
      amount: roundFiat(input.amount, invoice.currency).toFixed(),
      currency: invoice.currency,
      asset,
      status: 'pending_claim',
      reason: input.reason ?? 'requested_by_customer',
      note: input.note ?? '',
      claimToken: token,
      expiresAt: new Date(Date.now() + settings.refundClaimDays * 86_400_000),
    },
  })
  const ctx = { storeId: invoice.storeId, livemode: invoice.livemode }
  await emitEvent(client, ctx, 'refund.created', serializeRefund(refund))
  if ((input.notify ?? true) && invoice.customerEmail) {
    await queueEmail(
      invoice.customerEmail,
      {
        subject: `${settings.name} sent you a refund`,
        heading: 'Claim your refund',
        paragraphs: [`${settings.name} is refunding ${dec(refund.amount).toFixed()} ${refund.currency} for invoice ${invoice.number}.`, 'Tell us where to send it: choose a crypto and paste your wallet address.'],
        action: { label: 'Claim refund', url: refundClaimUrl(token) },
        footer: `The link expires on ${refund.expiresAt.toISOString().slice(0, 10)}.`,
        brandColor: settings.brandColor,
        brandName: settings.name,
      },
      client,
    )
  }
  return refund
}

export const createRefund = async (ctx: Ctx, input: { invoiceId: string; amount?: string; asset?: string; reason?: string; note?: string; method?: 'claim_link' | 'balance'; notify?: boolean }) => {
  requirePermission(ctx, 'refunds:write')
  const invoice = await getInvoice(ctx, input.invoiceId)
  if (!['paid', 'expired', 'canceled', 'invalid', 'processing'].includes(invoice.status) || dec(invoice.amountPaid).add(invoice.amountFromBalance).lte(0)) {
    throw invalid('nothing_to_refund', 'This invoice has not received any payment')
  }
  const refundable = await refundableAmount(db, invoice)
  const amount = input.amount ? roundFiat(input.amount, invoice.currency) : roundFiat(refundable, invoice.currency)
  if (amount.lte(0)) throw invalid('invalid_amount', 'Amount must be positive', 'amount')
  if (amount.gt(refundable)) throw invalid('amount_too_large', `At most ${refundable.toFixed()} ${invoice.currency} can be refunded`, 'amount')
  if (input.asset && !findAsset(input.asset, await customAssets(ctx.storeId, ctx.livemode))) throw invalid('invalid_asset', 'Unknown asset', 'asset')
  const refund = await db.$transaction(async tx => {
    if (input.method === 'balance') {
      if (!invoice.customerId) throw invalid('customer_required', 'Store credit needs a customer on the invoice')
      await adjustBalance(tx, ctx, { customerId: invoice.customerId, currency: invoice.currency, amount, type: 'refund_credit', description: `Refund of invoice ${invoice.number}`, invoiceId: invoice.id })
      const created = await tx.refund.create({
        data: {
          id: newId('refund'),
          storeId: ctx.storeId,
          livemode: ctx.livemode,
          invoiceId: invoice.id,
          amount: amount.toFixed(),
          currency: invoice.currency,
          asset: 'BALANCE',
          status: 'sent',
          reason: input.reason ?? 'requested_by_customer',
          note: input.note ?? 'Credited to the customer balance',
          claimToken: newToken(24),
          expiresAt: new Date(),
        },
      })
      await emitEvent(tx, ctx, 'refund.created', serializeRefund(created))
      await emitEvent(tx, ctx, 'refund.sent', serializeRefund(created))
      return created
    }
    return createRefundInternal(tx, invoice, { amount: amount.toFixed(), asset: input.asset, reason: input.reason, note: input.note, notify: input.notify })
  })
  await audit(ctx, 'refund.created', { type: 'refund', id: refund.id }, { amount: amount.toFixed(), invoiceId: invoice.id })
  return refund
}

export const getRefund = async (ctx: Ctx, id: string) => {
  const refund = await db.refund.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!refund) throw notFound('refund', id)
  return refund
}

export const listRefunds = (ctx: Ctx, params: PageParams & { status?: string; invoiceId?: string } = {}) =>
  paginate(params, args =>
    db.refund.findMany({
      where: { storeId: ctx.storeId, livemode: ctx.livemode, ...(params.status ? { status: params.status } : {}), ...(params.invoiceId ? { invoiceId: params.invoiceId } : {}) },
      orderBy: ORDER_NEWEST,
      ...args,
    }),
  )

export const cancelRefund = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'refunds:write')
  const refund = await getRefund(ctx, id)
  if (!['pending_claim', 'claimed'].includes(refund.status)) throw invalid('refund_not_cancelable', `A ${refund.status} refund cannot be canceled`)
  return db.$transaction(async tx => {
    const updated = await tx.refund.update({ where: { id }, data: { status: 'canceled' } })
    if (refund.payoutId) await tx.payout.updateMany({ where: { id: refund.payoutId, status: { in: ['pending', 'approved'] } }, data: { status: 'canceled' } })
    await emitEvent(tx, ctx, 'refund.canceled', serializeRefund(updated))
    return updated
  })
}

// ───────────── Public claim page ─────────────

export const getRefundByToken = async (token: string) => {
  const refund = await db.refund.findUnique({ where: { claimToken: token } })
  if (!refund) throw notFound('refund')
  const store = await db.store.findUniqueOrThrow({ where: { id: refund.storeId } })
  const invoice = await db.invoice.findUniqueOrThrow({ where: { id: refund.invoiceId } })
  const assets = (await db.wallet.findMany({ where: { storeId: refund.storeId, livemode: refund.livemode, archivedAt: null } }))
    .flatMap(wallet => wallet.assets)
    .filter((code, index, all) => all.indexOf(code) === index && code !== 'BTC_LIGHTNING')
  return { refund, store, invoice, assets }
}

/** The customer chooses an asset and an address; a payout awaiting approval is created. */
export const claimRefund = async (token: string, input: { asset: string; address: string; memo?: string }) => {
  const { refund, invoice } = await getRefundByToken(token)
  if (refund.status !== 'pending_claim') throw new ZPayError('invalid_request_error', 'refund_already_claimed', 'This refund was already claimed')
  if (refund.expiresAt < new Date()) throw new ZPayError('invalid_request_error', 'refund_expired', 'This refund link has expired. Contact the merchant.')
  const asset = findAsset(input.asset, await customAssets(refund.storeId, refund.livemode))
  if (!asset) throw invalid('invalid_asset', 'Choose a crypto', 'asset')
  const network: Network = networkFor(refund.livemode)
  const address = input.address.trim()
  if (!isValidAddress(asset.chain, network, address)) throw invalid('invalid_address', `This is not a valid ${getChain(asset.chain).name} address`, 'address')
  const family = getChain(asset.chain).family
  const memo = (input.memo ?? '').trim()
  if (family === 'xrp' && memo && !/^\d{1,10}$/.test(memo)) throw invalid('invalid_memo', 'Destination tags are numbers', 'memo')
  const settings = await loadStoreSettings(db, refund.storeId)
  const rate = await quoteRate(asset.rateSymbol, refund.currency, { manual: settings.manualRates }, asset.peg)
  const amountAtomic = toAtomic(dec(refund.amount).div(rate), asset.decimals)
  const ctx = { storeId: refund.storeId, livemode: refund.livemode }
  return db.$transaction(async tx => {
    const payout = await tx.payout.create({
      data: {
        id: newId('payout'),
        storeId: refund.storeId,
        livemode: refund.livemode,
        asset: asset.code,
        chain: asset.chain,
        network,
        amountAtomic: amountAtomic.toString(),
        destination: address,
        memo,
        status: 'pending',
        source: 'refund',
        refundId: refund.id,
        description: `Refund ${refund.id} · invoice ${invoice.number}`,
      },
    })
    const updated = await tx.refund.update({ where: { id: refund.id }, data: { status: 'claimed', asset: asset.code, destinationAddress: address, destinationMemo: memo, claimedAt: new Date(), payoutId: payout.id } })
    await emitEvent(tx, ctx, 'refund.claimed', serializeRefund(updated))
    await emitEvent(tx, ctx, 'payout.created', serializePayout(payout))
    return updated
  })
}
