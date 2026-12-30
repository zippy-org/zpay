import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import * as core from '@zpay/core'
import { db } from '@zpay/db'
import { clearSessionCookie, MODE_COOKIE, setPreferenceCookie, setSessionCookie, STORE_COOKIE } from '../session'
import { authedProcedure, publicProcedure, router } from '../trpc'

const email = z.string().trim().email().max(200)
const password = z.string().min(1).max(200)

export const authRouter = router({
  me: publicProcedure.query(async ({ ctx }) => {
    if (!ctx.user) return { user: null, stores: [], registrationOpen: await core.isRegistrationOpen() }
    const memberships = await core.listStoresForUser(ctx.user.id)
    return {
      user: { id: ctx.user.id, email: ctx.user.email, name: ctx.user.name, isServerAdmin: ctx.user.isServerAdmin, totpEnabled: ctx.user.totpEnabled },
      stores: memberships.map(entry => ({ id: entry.storeId, name: entry.store.name, role: entry.role, logoUrl: entry.store.logoUrl, brandColor: entry.store.brandColor, onboarded: Boolean(entry.store.onboardedAt) })),
      currentStoreId: memberships.some(entry => entry.storeId === ctx.storeId) ? ctx.storeId : (memberships[0]?.storeId ?? null),
      livemode: ctx.livemode,
      registrationOpen: false,
    }
  }),

  register: publicProcedure.input(z.object({ email, password, name: z.string().max(120).optional(), invitation: z.string().optional() })).mutation(async ({ input, ctx }) => {
    const user = await core.register(input)
    if (input.invitation) {
      const storeId = await core.acceptInvitation(input.invitation, user.id)
      await setPreferenceCookie(STORE_COOKIE, storeId)
    }
    const token = await core.createSessionForUser(user.id, ctx.meta)
    await setSessionCookie(token)
    return { userId: user.id, isServerAdmin: user.isServerAdmin }
  }),

  login: publicProcedure.input(z.object({ email, password })).mutation(async ({ input, ctx }) => {
    const result = await core.login({ ...input, ...ctx.meta })
    await setSessionCookie(result.token, result.twoFactorRequired ? 600 : undefined)
    // Land where the merchant actually works: live once the store has a live wallet, test before that.
    const memberships = await core.listStoresForUser(result.userId)
    const store = memberships.find(entry => entry.storeId === ctx.storeId) ?? memberships[0]
    if (store) {
      await setPreferenceCookie(STORE_COOKIE, store.storeId)
      const live = await db.wallet.count({ where: { storeId: store.storeId, livemode: true, archivedAt: null } })
      await setPreferenceCookie(MODE_COOKIE, live ? 'live' : 'test')
    }
    return { twoFactorRequired: result.twoFactorRequired }
  }),

  verifyTwoFactor: publicProcedure.input(z.object({ code: z.string().min(6).max(20) })).mutation(async ({ input }) => {
    const { cookies } = await import('next/headers')
    const token = (await cookies()).get('zpay_session')?.value
    if (!token) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sign in again' })
    await core.verifySecondFactor(token, input.code)
    await setSessionCookie(token)
    return { ok: true }
  }),

  logout: publicProcedure.mutation(async ({ ctx }) => {
    if (ctx.session) await core.logout(ctx.session.token)
    await clearSessionCookie()
    return { ok: true }
  }),

  requestPasswordReset: publicProcedure.input(z.object({ email })).mutation(async ({ input }) => {
    await core.requestPasswordReset(input.email)
    return { ok: true }
  }),

  resetPassword: publicProcedure.input(z.object({ token: z.string().min(10), password })).mutation(async ({ input }) => {
    await core.resetPassword(input.token, input.password)
    return { ok: true }
  }),

  invitation: publicProcedure.input(z.object({ token: z.string() })).query(async ({ input }) => {
    const invitation = await core.getInvitation(input.token)
    return { email: invitation.email, role: invitation.role, storeName: invitation.store.name }
  }),

  acceptInvitation: authedProcedure.input(z.object({ token: z.string() })).mutation(async ({ input, ctx }) => {
    const storeId = await core.acceptInvitation(input.token, ctx.user.id)
    await setPreferenceCookie(STORE_COOKIE, storeId)
    return { storeId }
  }),

  updateProfile: authedProcedure.input(z.object({ name: z.string().max(120).optional(), locale: z.string().max(10).optional() })).mutation(({ input, ctx }) => core.updateProfile(ctx.user.id, input).then(() => ({ ok: true }))),

  changePassword: authedProcedure.input(z.object({ current: password, next: password })).mutation(async ({ input, ctx }) => {
    await core.changePassword(ctx.user.id, input.current, input.next, ctx.session.token)
    return { ok: true }
  }),

  sessions: authedProcedure.query(async ({ ctx }) => {
    const sessions = await core.listSessions(ctx.user.id)
    const current = core.sha256Hex(ctx.session.token)
    return sessions.map(session => ({ id: session.id, ip: session.ip, userAgent: session.userAgent, lastSeenAt: session.lastSeenAt, createdAt: session.createdAt, current: session.id === current }))
  }),

  revokeSession: authedProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.revokeSession(ctx.user.id, input.id).then(() => ({ ok: true }))),
  revokeOtherSessions: authedProcedure.mutation(({ ctx }) => core.revokeOtherSessions(ctx.user.id, ctx.session.token).then(() => ({ ok: true }))),

  startTotp: authedProcedure.mutation(async ({ ctx }) => {
    const QRCode = (await import('qrcode')).default
    const setup = await core.startTotpSetup(ctx.user.id)
    return { secret: setup.secret, otpauthUrl: setup.otpauthUrl, qr: await QRCode.toDataURL(setup.otpauthUrl, { margin: 1, width: 200 }) }
  }),
  confirmTotp: authedProcedure.input(z.object({ code: z.string().min(6).max(8) })).mutation(({ input, ctx }) => core.confirmTotpSetup(ctx.user.id, input.code)),
  disableTotp: authedProcedure.input(z.object({ password })).mutation(({ input, ctx }) => core.disableTotp(ctx.user.id, input.password).then(() => ({ ok: true }))),
})
