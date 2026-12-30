import { z } from 'zod'
import * as core from '@zpay/core'
import { router, storeProcedure } from '../trpc'

const collect = z
  .object({
    email: z.boolean().optional(),
    name: z.boolean().optional(),
    phone: z.boolean().optional(),
    address: z.enum(['none', 'billing', 'shipping']).optional(),
    terms: z.boolean().optional(),
    customFields: z.array(z.object({ key: z.string(), label: z.string(), type: z.enum(['text', 'number', 'dropdown']), required: z.boolean(), options: z.array(z.string()) })).optional(),
  })
  .optional()

const linkInput = z.object({
  name: z.string().max(120).optional(),
  lineItems: z.array(z.object({ price: z.string(), quantity: z.number().int().min(1).max(999).optional(), adjustableQuantity: z.object({ enabled: z.boolean(), minimum: z.number().int().optional(), maximum: z.number().int().optional() }).optional() })).min(1),
  allowPromotionCodes: z.boolean().optional(),
  afterCompletion: z.object({ type: z.enum(['hosted', 'redirect']), url: z.string().optional(), message: z.string().max(400).optional() }).optional(),
  collect,
  allowedAssets: z.array(z.string()).optional(),
  themeId: z.string().nullable().optional(),
  maxRedemptions: z.number().int().min(1).nullable().optional(),
  metadata: z.record(z.string(), z.string()).optional(),
  active: z.boolean().optional(),
})

export const checkoutRouter = router({
  sessions: storeProcedure.input(z.object({ cursor: z.string().nullish(), status: z.string().optional(), paymentLinkId: z.string().optional() })).query(async ({ input, ctx }) => {
    const page = await core.listCheckoutSessions(ctx.zctx, { startingAfter: input.cursor, status: input.status, paymentLinkId: input.paymentLinkId, limit: 25 })
    return { data: page.data.map(core.serializeCheckoutSession), hasMore: page.hasMore, nextCursor: page.nextCursor }
  }),
  session: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => core.serializeCheckoutSession(await core.getCheckoutSession(ctx.zctx, input.id))),
  createSession: storeProcedure
    .input(
      z.object({
        lineItems: z.array(z.object({ price: z.string().optional(), priceData: z.object({ currency: z.string(), unitAmount: z.string(), productData: z.object({ name: z.string(), description: z.string().optional() }) }).optional(), quantity: z.number().int().optional() })).min(1),
        successUrl: z.string().optional(),
        cancelUrl: z.string().optional(),
        customerEmail: z.string().optional(),
        allowPromotionCodes: z.boolean().optional(),
        themeId: z.string().nullable().optional(),
        collect,
      }),
    )
    .mutation(async ({ input, ctx }) => core.serializeCheckoutSession(await core.createCheckoutSession(ctx.zctx, input))),
  expireSession: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => core.serializeCheckoutSession(await core.expireCheckoutSession(ctx.zctx, input.id))),

  links: storeProcedure.input(z.object({ cursor: z.string().nullish(), active: z.boolean().optional() }).optional()).query(async ({ input, ctx }) => {
    const page = await core.listPaymentLinks(ctx.zctx, { startingAfter: input?.cursor, active: input?.active, limit: 50 })
    return { data: page.data.map(core.serializePaymentLink), hasMore: page.hasMore, nextCursor: page.nextCursor }
  }),
  link: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => core.serializePaymentLink(await core.getPaymentLink(ctx.zctx, input.id))),
  createLink: storeProcedure.input(linkInput).mutation(async ({ input, ctx }) => core.serializePaymentLink(await core.createPaymentLink(ctx.zctx, input))),
  updateLink: storeProcedure.input(linkInput.partial().extend({ id: z.string() })).mutation(async ({ input: { id, ...patch }, ctx }) => core.serializePaymentLink(await core.updatePaymentLink(ctx.zctx, id, patch))),
})
