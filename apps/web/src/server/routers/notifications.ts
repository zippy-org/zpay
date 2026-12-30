import { z } from 'zod'
import * as core from '@zpay/core'
import { router, storeProcedure } from '../trpc'

export const notificationsRouter = router({
  inbox: storeProcedure.query(async ({ ctx }) => {
    const [items, unread] = await Promise.all([core.listNotifications(ctx.zctx, 30), core.unreadCount(ctx.zctx)])
    return { items, unread }
  }),
  markRead: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.markNotificationRead(ctx.zctx, input.id).then(() => ({ ok: true }))),
  markAllRead: storeProcedure.mutation(({ ctx }) => core.markAllNotificationsRead(ctx.zctx).then(() => ({ ok: true }))),
  channels: storeProcedure.query(({ ctx }) => core.listChannels(ctx.zctx)),
  createChannel: storeProcedure
    .input(z.object({ type: z.enum(['email', 'telegram', 'discord', 'slack']), name: z.string().max(80).optional(), events: z.array(z.string()), config: z.object({ to: z.string().optional(), botToken: z.string().optional(), chatId: z.string().optional(), webhookUrl: z.string().optional() }) }))
    .mutation(({ input, ctx }) => core.createChannel(ctx.zctx, input).then(channel => ({ id: channel.id }))),
  updateChannel: storeProcedure.input(z.object({ id: z.string(), events: z.array(z.string()).optional(), enabled: z.boolean().optional(), name: z.string().optional() })).mutation(({ input: { id, ...patch }, ctx }) => core.updateChannel(ctx.zctx, id, patch).then(() => ({ ok: true }))),
  deleteChannel: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.deleteChannel(ctx.zctx, input.id).then(() => ({ ok: true }))),
  testChannel: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => {
    const result = await core.sendTestNotification(ctx.zctx, input.id)
    return { status: result.status, error: result.error }
  }),
})
