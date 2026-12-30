import { z } from 'zod'
import * as core from '@zpay/core'
import { db } from '@zpay/db'
import { router, storeProcedure } from '../trpc'

/** Payout + what the UI needs to execute it: wallet URI for the QR code and EVM details for the browser-wallet button. */
const payoutViews = async (ctx: { storeId: string; livemode: boolean }, payouts: Awaited<ReturnType<typeof core.getPayout>>[]) => {
  const custom = await core.customAssets(ctx.storeId, ctx.livemode)
  return payouts.map(payout => {
    const serialized = core.serializePayout(payout)
    const asset = core.findAsset(payout.asset, custom)
    if (!asset) return { ...serialized, payment_uri: null, wallet: null }
    const chain = core.getChain(asset.chain)
    const network = payout.network as core.Network
    return {
      ...serialized,
      payment_uri: core.buildPaymentUri({ asset, network, address: payout.destination, memo: payout.memo, amountAtomic: BigInt(serialized.amount_atomic), message: payout.description || undefined }),
      wallet: { symbol: asset.symbol, decimals: asset.decimals, native: asset.native, family: chain.family, chainName: chain.name, evmChainId: chain.networks[network]?.evmChainId ?? null, contract: core.assetContract(asset, network) ?? null },
    }
  })
}

export const treasuryRouter = router({
  refunds: storeProcedure.input(z.object({ status: z.string().optional(), cursor: z.string().nullish() }).optional()).query(async ({ input, ctx }) => {
    const page = await core.listRefunds(ctx.zctx, { status: input?.status, startingAfter: input?.cursor, limit: 50 })
    const invoices = await db.invoice.findMany({ where: { id: { in: page.data.map(refund => refund.invoiceId) } }, select: { id: true, number: true, customerEmail: true } })
    return { data: page.data.map(refund => ({ ...core.serializeRefund(refund), invoice_number: invoices.find(i => i.id === refund.invoiceId)?.number ?? null, customer_email: invoices.find(i => i.id === refund.invoiceId)?.customerEmail || null })), hasMore: page.hasMore, nextCursor: page.nextCursor }
  }),
  createRefund: storeProcedure
    .input(z.object({ invoiceId: z.string(), amount: z.string().optional(), asset: z.string().optional(), reason: z.string().optional(), note: z.string().max(500).optional(), method: z.enum(['claim_link', 'balance']).optional(), notify: z.boolean().optional() }))
    .mutation(async ({ input, ctx }) => core.serializeRefund(await core.createRefund(ctx.zctx, input))),
  cancelRefund: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => core.serializeRefund(await core.cancelRefund(ctx.zctx, input.id))),

  payouts: storeProcedure.input(z.object({ status: z.string().optional(), source: z.string().optional(), cursor: z.string().nullish() }).optional()).query(async ({ input, ctx }) => {
    const page = await core.listPayouts(ctx.zctx, { status: input?.status, source: input?.source, startingAfter: input?.cursor, limit: 50 })
    return { data: await payoutViews(ctx.zctx, page.data), hasMore: page.hasMore, nextCursor: page.nextCursor }
  }),
  createPayout: storeProcedure.input(z.object({ asset: z.string(), amount: z.string(), destination: z.string(), memo: z.string().optional(), description: z.string().max(300).optional() })).mutation(async ({ input, ctx }) => core.serializePayout(await core.createPayout(ctx.zctx, input))),
  payout: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => (await payoutViews(ctx.zctx, [await core.getPayout(ctx.zctx, input.id)]))[0]!),
  payoutCounts: storeProcedure.query(async ({ ctx }) => {
    const rows = await db.payout.groupBy({ by: ['status'], where: { storeId: ctx.zctx.storeId, livemode: ctx.zctx.livemode }, _count: { _all: true } })
    return Object.fromEntries(rows.map(row => [row.status, row._count._all])) as Record<string, number>
  }),
  refundCounts: storeProcedure.query(async ({ ctx }) => {
    const rows = await db.refund.groupBy({ by: ['status'], where: { storeId: ctx.zctx.storeId, livemode: ctx.zctx.livemode }, _count: { _all: true } })
    return Object.fromEntries(rows.map(row => [row.status, row._count._all])) as Record<string, number>
  }),
  approvePayout: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => core.serializePayout(await core.approvePayout(ctx.zctx, input.id))),
  markPayoutSent: storeProcedure.input(z.object({ id: z.string(), txid: z.string() })).mutation(async ({ input, ctx }) => core.serializePayout(await core.markPayoutSent(ctx.zctx, input.id, input.txid))),
  markPayoutFailed: storeProcedure.input(z.object({ id: z.string(), error: z.string() })).mutation(async ({ input, ctx }) => core.serializePayout(await core.markPayoutFailed(ctx.zctx, input.id, input.error))),
  cancelPayout: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => core.serializePayout(await core.cancelPayout(ctx.zctx, input.id))),

  balances: storeProcedure.query(({ ctx }) => core.receivedBalances(ctx.zctx)),
  overview: storeProcedure.input(z.object({ from: z.date(), to: z.date() })).query(({ input, ctx }) => core.dashboardOverview(ctx.zctx, input)),
  rates: storeProcedure.query(async () => (await core.listRates()).map(rate => ({ id: rate.id, rate: rate.rate.toString(), updatedAt: rate.updatedAt, sources: rate.sources }))),
})
