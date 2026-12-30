import { z } from 'zod'
import * as core from '@zpay/core'
import { MODE_COOKIE, setPreferenceCookie, STORE_COOKIE } from '../session'
import { authedProcedure, router, storeProcedure } from '../trpc'

const storePatch = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  defaultCurrency: z.string().length(3).optional(),
  timezone: z.string().max(60).optional(),
  supportEmail: z.string().max(200).optional(),
  supportUrl: z.string().max(500).optional(),
  websiteUrl: z.string().max(500).optional(),
  termsUrl: z.string().max(500).optional(),
  privacyUrl: z.string().max(500).optional(),
  statementDescriptor: z.string().max(40).optional(),
  logoUrl: z.string().max(2048).optional(),
  iconUrl: z.string().max(2048).optional(),
  brandColor: z.string().optional(),
})

const role = z.enum(['owner', 'admin', 'developer', 'analyst', 'support'])

export const storesRouter = router({
  create: authedProcedure.input(z.object({ name: z.string().min(1).max(80), defaultCurrency: z.string().length(3), websiteUrl: z.string().max(500).optional() })).mutation(async ({ input, ctx }) => {
    const store = await core.createStore(ctx.user.id, input)
    await setPreferenceCookie(STORE_COOKIE, store.id)
    await setPreferenceCookie(MODE_COOKIE, 'test')
    return { id: store.id }
  }),

  switch: authedProcedure.input(z.object({ storeId: z.string() })).mutation(async ({ input, ctx }) => {
    await core.getMembership(ctx.user.id, input.storeId)
    await setPreferenceCookie(STORE_COOKIE, input.storeId)
    return { ok: true }
  }),

  setMode: authedProcedure.input(z.object({ livemode: z.boolean() })).mutation(async ({ input }) => {
    await setPreferenceCookie(MODE_COOKIE, input.livemode ? 'live' : 'test')
    return { livemode: input.livemode }
  }),

  current: storeProcedure.query(async ({ ctx }) => {
    const store = await core.getStore(ctx.zctx.storeId)
    const [liveWallets, testWallets] = await Promise.all([
      core.listWallets({ ...ctx.zctx, livemode: true }),
      core.listWallets({ ...ctx.zctx, livemode: false }),
    ])
    return {
      id: store.id,
      name: store.name,
      defaultCurrency: store.defaultCurrency,
      timezone: store.timezone,
      supportEmail: store.supportEmail,
      supportUrl: store.supportUrl,
      websiteUrl: store.websiteUrl,
      termsUrl: store.termsUrl,
      privacyUrl: store.privacyUrl,
      statementDescriptor: store.statementDescriptor,
      logoUrl: store.logoUrl,
      iconUrl: store.iconUrl,
      brandColor: store.brandColor,
      settings: store.parsedSettings,
      onboardedAt: store.onboardedAt,
      createdAt: store.createdAt,
      role: ctx.role,
      livemode: ctx.zctx.livemode,
      walletCounts: { live: liveWallets.length, test: testWallets.length },
    }
  }),

  update: storeProcedure.input(storePatch).mutation(({ input, ctx }) => core.updateStore(ctx.zctx, input).then(store => ({ id: store.id }))),
  updateSettings: storeProcedure.input(core.storeSettingsSchema.partial()).mutation(({ input, ctx }) => core.updateStoreSettings(ctx.zctx, input)),
  completeOnboarding: storeProcedure.mutation(({ ctx }) => core.completeOnboarding(ctx.zctx).then(() => ({ ok: true }))),
  archive: storeProcedure.mutation(({ ctx }) => core.archiveStore(ctx.zctx).then(() => ({ ok: true }))),

  members: storeProcedure.query(async ({ ctx }) => {
    const [members, invitations] = await Promise.all([core.listMembers(ctx.zctx), core.listInvitations(ctx.zctx)])
    return {
      members: members.map(member => ({ id: member.id, role: member.role, createdAt: member.createdAt, user: member.user, isYou: member.userId === ctx.user.id })),
      invitations: invitations.map(invitation => ({ id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt, createdAt: invitation.createdAt })),
    }
  }),
  invite: storeProcedure.input(z.object({ email: z.string().email(), role })).mutation(async ({ input, ctx }) => {
    const { url } = await core.inviteMember(ctx.zctx, input)
    return { url }
  }),
  revokeInvitation: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.revokeInvitation(ctx.zctx, input.id).then(() => ({ ok: true }))),
  updateRole: storeProcedure.input(z.object({ membershipId: z.string(), role })).mutation(({ input, ctx }) => core.updateMemberRole(ctx.zctx, input.membershipId, input.role).then(() => ({ ok: true }))),
  removeMember: storeProcedure.input(z.object({ membershipId: z.string() })).mutation(({ input, ctx }) => core.removeMember(ctx.zctx, input.membershipId).then(() => ({ ok: true }))),

  auditLogs: storeProcedure.input(z.object({ cursor: z.string().optional() }).optional()).query(async ({ input, ctx }) => {
    const rows = await core.listAuditLogs(ctx.zctx.storeId, 50, input?.cursor)
    return rows
  }),
})
