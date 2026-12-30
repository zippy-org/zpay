import { z } from 'zod'
import * as core from '@zpay/core'
import { router, storeProcedure } from '../trpc'

const priceInput = z.object({
  currency: z.string().min(3).max(5),
  unitAmount: z.string().nullable().optional(),
  customUnitAmount: z.object({ minimum: z.string().optional(), maximum: z.string().optional(), preset: z.string().optional() }).nullable().optional(),
  type: z.enum(['one_time', 'recurring']).optional(),
  interval: z.enum(['day', 'week', 'month', 'year']).optional(),
  intervalCount: z.number().int().min(1).max(36).optional(),
  trialDays: z.number().int().min(0).max(730).optional(),
  nickname: z.string().max(120).optional(),
})

export const catalogRouter = router({
  products: storeProcedure.input(z.object({ cursor: z.string().nullish(), active: z.boolean().optional(), query: z.string().optional() }).optional()).query(async ({ input, ctx }) => {
    const page = await core.listProducts(ctx.zctx, { startingAfter: input?.cursor, active: input?.active, query: input?.query, limit: 50 })
    return { data: page.data.map(core.serializeProduct), hasMore: page.hasMore, nextCursor: page.nextCursor }
  }),
  product: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => core.serializeProduct(await core.getProduct(ctx.zctx, input.id))),
  createProduct: storeProcedure
    .input(z.object({ name: z.string().min(1).max(200), description: z.string().max(2000).optional(), images: z.array(z.string()).optional(), unitLabel: z.string().max(40).optional(), metadata: z.record(z.string(), z.string()).optional(), price: priceInput.optional() }))
    .mutation(async ({ input, ctx }) => core.serializeProduct(await core.createProduct(ctx.zctx, input))),
  updateProduct: storeProcedure
    .input(z.object({ id: z.string(), name: z.string().optional(), description: z.string().optional(), images: z.array(z.string()).optional(), unitLabel: z.string().optional(), active: z.boolean().optional(), metadata: z.record(z.string(), z.string()).optional() }))
    .mutation(async ({ input: { id, ...patch }, ctx }) => core.serializeProduct(await core.updateProduct(ctx.zctx, id, patch))),
  archiveProduct: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.deleteProduct(ctx.zctx, input.id).then(() => ({ ok: true }))),

  prices: storeProcedure.input(z.object({ productId: z.string().optional(), active: z.boolean().optional(), type: z.string().optional() }).optional()).query(async ({ input, ctx }) => {
    const page = await core.listPrices(ctx.zctx, { productId: input?.productId, active: input?.active, type: input?.type, limit: 100 })
    return page.data.map(price => ({ ...core.serializePrice(price), product_name: price.product.name, product_image: price.product.images[0] ?? null }))
  }),
  createPrice: storeProcedure.input(priceInput.extend({ productId: z.string() })).mutation(async ({ input, ctx }) => core.serializePrice(await core.createPrice(ctx.zctx, input))),
  updatePrice: storeProcedure.input(z.object({ id: z.string(), active: z.boolean().optional(), nickname: z.string().optional() })).mutation(async ({ input: { id, ...patch }, ctx }) => core.serializePrice(await core.updatePrice(ctx.zctx, id, patch))),

  coupons: storeProcedure.query(async ({ ctx }) => {
    const page = await core.listCoupons(ctx.zctx, { limit: 100 })
    return page.data.map(coupon => ({ ...core.serializeCoupon(coupon), promotion_codes: coupon.promotionCodes.map(code => core.serializePromotionCode(code)) }))
  }),
  createCoupon: storeProcedure
    .input(z.object({ name: z.string().max(120), percentOff: z.number().nullable().optional(), amountOff: z.string().nullable().optional(), currency: z.string().nullable().optional(), duration: z.enum(['once', 'repeating', 'forever']).optional(), durationInCycles: z.number().int().nullable().optional(), maxRedemptions: z.number().int().nullable().optional(), redeemBy: z.date().nullable().optional() }))
    .mutation(async ({ input, ctx }) => core.serializeCoupon(await core.createCoupon(ctx.zctx, input))),
  updateCoupon: storeProcedure.input(z.object({ id: z.string(), name: z.string().optional(), valid: z.boolean().optional() })).mutation(async ({ input: { id, ...patch }, ctx }) => core.serializeCoupon(await core.updateCoupon(ctx.zctx, id, patch))),
  deleteCoupon: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.deleteCoupon(ctx.zctx, input.id).then(() => ({ ok: true }))),
  createPromotionCode: storeProcedure
    .input(z.object({ couponId: z.string(), code: z.string(), maxRedemptions: z.number().int().nullable().optional(), expiresAt: z.date().nullable().optional(), firstTimeOnly: z.boolean().optional(), minimumAmount: z.string().nullable().optional() }))
    .mutation(async ({ input, ctx }) => core.serializePromotionCode(await core.createPromotionCode(ctx.zctx, input))),
  updatePromotionCode: storeProcedure.input(z.object({ id: z.string(), active: z.boolean() })).mutation(async ({ input: { id, ...patch }, ctx }) => core.serializePromotionCode(await core.updatePromotionCode(ctx.zctx, id, patch))),
})
