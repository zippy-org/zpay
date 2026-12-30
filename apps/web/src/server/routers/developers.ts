import { z } from 'zod'
import * as core from '@zpay/core'
import { db } from '@zpay/db'
import { router, storeProcedure } from '../trpc'

export const developersRouter = router({
  apiKeys: storeProcedure.query(async ({ ctx }) => (await core.listApiKeys(ctx.zctx)).map(core.serializeApiKey)),
  createApiKey: storeProcedure
    .input(z.object({ type: z.enum(['secret', 'restricted', 'publishable']), name: z.string().max(80).optional(), scopes: z.array(z.string()).optional() }))
    .mutation(async ({ input, ctx }) => {
      const { key, token } = await core.createApiKey(ctx.zctx, input)
      return { key: core.serializeApiKey(key), token }
    }),
  revokeApiKey: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.revokeApiKey(ctx.zctx, input.id).then(() => ({ ok: true }))),
  rollApiKey: storeProcedure.input(z.object({ id: z.string(), graceHours: z.number().int().min(0).max(168).optional() })).mutation(async ({ input, ctx }) => {
    const { key, token } = await core.rollApiKey(ctx.zctx, input.id, input.graceHours)
    return { key: core.serializeApiKey(key), token }
  }),
  scopes: storeProcedure.query(() => Object.entries(core.SCOPE_LABELS).filter(([scope]) => scope !== 'checkout:create').map(([scope, label]) => ({ scope, label }))),

  eventTypes: storeProcedure.query(() => Object.entries(core.EVENT_TYPES).map(([type, description]) => ({ type, description }))),
  webhooks: storeProcedure.query(async ({ ctx }) => {
    const endpoints = await core.listWebhookEndpoints(ctx.zctx)
    const stats = await db.webhookDelivery.groupBy({ by: ['endpointId', 'status'], where: { endpointId: { in: endpoints.map(endpoint => endpoint.id) }, createdAt: { gt: new Date(Date.now() - 7 * 86_400_000) } }, _count: { _all: true } })
    return endpoints.map(endpoint => ({
      ...core.serializeWebhookEndpoint(endpoint),
      stats: Object.fromEntries(stats.filter(entry => entry.endpointId === endpoint.id).map(entry => [entry.status, entry._count._all])),
    }))
  }),
  webhook: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => core.serializeWebhookEndpoint(await core.getWebhookEndpoint(ctx.zctx, input.id))),
  createWebhook: storeProcedure.input(z.object({ url: z.string().url(), enabledEvents: z.array(z.string()).min(1), description: z.string().max(200).optional() })).mutation(async ({ input, ctx }) => {
    const { endpoint, secret } = await core.createWebhookEndpoint(ctx.zctx, input)
    return { endpoint: core.serializeWebhookEndpoint(endpoint), secret }
  }),
  updateWebhook: storeProcedure
    .input(z.object({ id: z.string(), url: z.string().url().optional(), enabledEvents: z.array(z.string()).optional(), description: z.string().optional(), status: z.enum(['enabled', 'disabled']).optional() }))
    .mutation(async ({ input: { id, ...patch }, ctx }) => core.serializeWebhookEndpoint(await core.updateWebhookEndpoint(ctx.zctx, id, patch))),
  deleteWebhook: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.deleteWebhookEndpoint(ctx.zctx, input.id).then(() => ({ ok: true }))),
  revealSecret: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => ({ secret: await core.revealWebhookSecret(ctx.zctx, input.id) })),
  rotateSecret: storeProcedure.input(z.object({ id: z.string(), graceHours: z.number().int().min(0).max(168).optional() })).mutation(async ({ input, ctx }) => ({ secret: await core.rotateWebhookSecret(ctx.zctx, input.id, input.graceHours) })),
  deliveries: storeProcedure.input(z.object({ endpointId: z.string(), cursor: z.string().nullish(), status: z.string().optional() })).query(async ({ input, ctx }) => {
    const page = await core.listDeliveries(ctx.zctx, input.endpointId, { startingAfter: input.cursor, status: input.status, limit: 50 })
    return { data: page.data.map(core.serializeWebhookDelivery), hasMore: page.hasMore, nextCursor: page.nextCursor }
  }),
  delivery: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => {
    const delivery = await db.webhookDelivery.findUniqueOrThrow({ where: { id: input.id }, include: { event: true, endpoint: true } })
    if (delivery.endpoint.storeId !== ctx.zctx.storeId) throw new Error('Not found')
    return { ...core.serializeWebhookDelivery(delivery), payload: core.serializeEvent(delivery.event) }
  }),
  redeliver: storeProcedure.input(z.object({ deliveryId: z.string() })).mutation(async ({ input, ctx }) => core.serializeWebhookDelivery(await core.redeliver(ctx.zctx, input.deliveryId))),
  sendTest: storeProcedure.input(z.object({ endpointId: z.string() })).mutation(async ({ input, ctx }) => core.serializeWebhookDelivery(await core.sendTestEvent(ctx.zctx, input.endpointId))),

  events: storeProcedure.input(z.object({ cursor: z.string().nullish(), type: z.string().optional(), objectId: z.string().optional() }).optional()).query(async ({ input, ctx }) => {
    const page = await core.listEvents(ctx.zctx, { startingAfter: input?.cursor ?? undefined, type: input?.type, objectId: input?.objectId, limit: 50 })
    return { data: page.data.map(core.serializeEvent), hasMore: page.hasMore, nextCursor: page.data.at(-1)?.id ?? null }
  }),
  event: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => {
    const event = await db.event.findFirstOrThrow({ where: { id: input.id, storeId: ctx.zctx.storeId, livemode: ctx.zctx.livemode } })
    const deliveries = await db.webhookDelivery.findMany({ where: { eventId: event.id }, include: { endpoint: true }, orderBy: { createdAt: 'desc' } })
    return { event: core.serializeEvent(event), deliveries: deliveries.map(delivery => ({ ...core.serializeWebhookDelivery(delivery), endpoint_url: delivery.endpoint.url })) }
  }),
  logs: storeProcedure.input(z.object({ status: z.enum(['success', 'error']).optional(), path: z.string().optional() }).optional()).query(({ input, ctx }) => core.listApiRequestLogs(ctx.zctx, { status: input?.status, path: input?.path, limit: 200 })),
})
