import { db } from '@zpay/db'
import { findAsset, getChain, networkFor } from '../assets'
import { isValidAddress } from '../chains/derivation'
import { invalid, notFound } from '../lib/errors'
import { newId } from '../lib/ids'
import { toAtomic } from '../lib/money'
import { ORDER_NEWEST, paginate, type PageParams } from '../lib/pagination'
import { audit } from './audit'
import type { Ctx } from './context'
import { emitEvent } from './events'
import { requirePermission } from './guard'
import { serializePayout, serializeRefund } from './serialize'
import { customAssets } from './wallets'

/**
 * ZPay never holds spending keys by default: a payout is a to-do with an exact amount
 * and destination that the merchant executes from their own wallet (or the browser
 * wallet button), then confirms with the transaction id.
 */
export const createPayout = async (ctx: Ctx, input: { asset: string; amount: string; destination: string; memo?: string; description?: string }) => {
  requirePermission(ctx, 'payouts:write')
  const asset = findAsset(input.asset, await customAssets(ctx.storeId, ctx.livemode))
  if (!asset) throw invalid('invalid_asset', 'Unknown asset', 'asset')
  const network = networkFor(ctx.livemode)
  if (!isValidAddress(asset.chain, network, input.destination)) throw invalid('invalid_address', `Invalid ${getChain(asset.chain).name} address`, 'destination')
  let amountAtomic: bigint
  try {
    amountAtomic = toAtomic(input.amount, asset.decimals)
  } catch {
    throw invalid('invalid_amount', 'Invalid amount', 'amount')
  }
  if (amountAtomic <= 0n) throw invalid('invalid_amount', 'Amount must be positive', 'amount')
  const payout = await db.$transaction(async tx => {
    const created = await tx.payout.create({
      data: {
        id: newId('payout'),
        storeId: ctx.storeId,
        livemode: ctx.livemode,
        asset: asset.code,
        chain: asset.chain,
        network,
        amountAtomic: amountAtomic.toString(),
        destination: input.destination.trim(),
        memo: input.memo?.trim() ?? '',
        status: 'pending',
        source: 'manual',
        description: input.description ?? '',
      },
    })
    await emitEvent(tx, ctx, 'payout.created', serializePayout(created))
    return created
  })
  await audit(ctx, 'payout.created', { type: 'payout', id: payout.id }, { asset: asset.code, amount: input.amount, destination: input.destination })
  return payout
}

export const getPayout = async (ctx: Ctx, id: string) => {
  const payout = await db.payout.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!payout) throw notFound('payout', id)
  return payout
}

export const listPayouts = (ctx: Ctx, params: PageParams & { status?: string; source?: string } = {}) =>
  paginate(params, args =>
    db.payout.findMany({
      where: { storeId: ctx.storeId, livemode: ctx.livemode, ...(params.status ? { status: params.status } : {}), ...(params.source ? { source: params.source } : {}) },
      orderBy: ORDER_NEWEST,
      ...args,
    }),
  )

const transition = async (ctx: Ctx, id: string, allowed: string[], data: Record<string, unknown>, event: 'payout.approved' | 'payout.sent' | 'payout.failed' | 'payout.canceled') => {
  requirePermission(ctx, 'payouts:write')
  const payout = await getPayout(ctx, id)
  if (!allowed.includes(payout.status)) throw invalid('invalid_payout_status', `A ${payout.status} payout cannot be ${event.split('.')[1]}`)
  return db.$transaction(async tx => {
    const updated = await tx.payout.update({ where: { id }, data })
    await emitEvent(tx, ctx, event, serializePayout(updated))
    if (payout.refundId) {
      const refundStatus = event === 'payout.sent' ? 'sent' : event === 'payout.approved' ? 'approved' : event === 'payout.canceled' ? 'canceled' : 'failed'
      const refund = await tx.refund.update({ where: { id: payout.refundId }, data: { status: refundStatus } })
      if (event === 'payout.sent') await emitEvent(tx, ctx, 'refund.sent', serializeRefund(refund))
      if (event === 'payout.canceled') await emitEvent(tx, ctx, 'refund.canceled', serializeRefund(refund))
    }
    await audit(ctx, event, { type: 'payout', id }, data, tx)
    return updated
  })
}

export const approvePayout = (ctx: Ctx, id: string) =>
  transition(ctx, id, ['pending'], { status: 'approved', approvedById: ctx.actor.type === 'user' ? ctx.actor.userId : null }, 'payout.approved')

export const markPayoutSent = async (ctx: Ctx, id: string, txid: string) => {
  const value = txid.trim()
  if (!/^[0-9a-zA-Z_:.-]{16,120}$/.test(value)) throw invalid('invalid_txid', 'Paste the transaction id (hash) of the transfer', 'txid')
  return transition(ctx, id, ['pending', 'approved', 'processing'], { status: 'sent', txid: value, sentAt: new Date() }, 'payout.sent')
}

export const markPayoutFailed = (ctx: Ctx, id: string, error: string) =>
  transition(ctx, id, ['approved', 'processing', 'sent'], { status: 'failed', error: error.slice(0, 500) }, 'payout.failed')

export const cancelPayout = (ctx: Ctx, id: string) => transition(ctx, id, ['pending', 'approved'], { status: 'canceled' }, 'payout.canceled')
