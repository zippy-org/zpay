import { z } from 'zod'
import * as core from '@zpay/core'
import { adminProcedure, router } from '../trpc'

export const adminRouter = router({
  overview: adminProcedure.query(({ ctx }) => core.admin.adminOverview(ctx.admin)),
  users: adminProcedure.query(({ ctx }) => core.admin.listUsers(ctx.admin)),
  setUserFlags: adminProcedure.input(z.object({ userId: z.string(), isServerAdmin: z.boolean().optional(), disabled: z.boolean().optional() })).mutation(({ input: { userId, ...patch }, ctx }) => core.admin.setUserFlags(ctx.admin, userId, patch).then(() => ({ ok: true }))),
  setRegistration: adminProcedure.input(z.object({ open: z.boolean() })).mutation(({ input, ctx }) => core.admin.setRegistration(ctx.admin, input.open).then(() => ({ ok: true }))),
  smtp: adminProcedure.query(({ ctx }) => core.admin.getSmtpSettings(ctx.admin)),
  setSmtp: adminProcedure.input(z.object({ url: z.string(), from: z.string() })).mutation(({ input, ctx }) => core.admin.setSmtpSettings(ctx.admin, input).then(() => ({ ok: true }))),
  testSmtp: adminProcedure.input(z.object({ to: z.string().email() })).mutation(({ input }) => core.testSmtp(input.to).then(() => ({ ok: true }))),
  chains: adminProcedure.input(z.object({ probe: z.boolean().optional() }).optional()).query(({ input, ctx }) => core.admin.chainEndpoints(ctx.admin, input?.probe ?? false)),
  setEndpoint: adminProcedure
    .input(z.object({ chain: z.string(), network: z.enum(['mainnet', 'testnet']), url: z.string().nullable(), backend: z.enum(['esplora', 'blockbook', 'bitcoind']).optional(), apiKey: z.string().optional() }))
    .mutation(({ input, ctx }) => {
      core.clearScannerCache()
      return core.admin.setChainEndpoint(ctx.admin, input.chain, input.network, input.url ? { url: input.url, backend: input.backend, apiKey: input.apiKey } : null).then(() => ({ ok: true }))
    }),
  refreshRates: adminProcedure.mutation(() => core.refreshRates()),
})
