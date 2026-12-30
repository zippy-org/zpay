import 'server-only'
import { initTRPC, TRPCError } from '@trpc/server'
import { cookies } from 'next/headers'
import { ZodError } from 'zod'
import { getMembership, listStoresForUser, ZPayError, type Ctx, type Role } from '@zpay/core'
import { MODE_COOKIE, readSession, requestMeta, STORE_COOKIE } from './session'
import { superjson } from './superjson'

export const createContext = async () => {
  const session = await readSession()
  const jar = await cookies()
  return {
    session,
    user: session?.user ?? null,
    storeId: jar.get(STORE_COOKIE)?.value ?? null,
    livemode: jar.get(MODE_COOKIE)?.value === 'live',
    meta: await requestMeta(),
  }
}

type Context = Awaited<ReturnType<typeof createContext>>

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const cause = error.cause
    return {
      ...shape,
      message: cause instanceof ZodError ? cause.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join(', ') : shape.message,
      data: {
        ...shape.data,
        zpay: cause instanceof ZPayError ? cause.toJSON() : null,
      },
    }
  },
})

const STATUS_TO_CODE: Record<number, TRPCError['code']> = { 400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 429: 'TOO_MANY_REQUESTS' }

/** Maps domain errors to tRPC errors (keeps the original message for the UI). */
const errorMapper = t.middleware(async ({ next }) => {
  const result = await next()
  if (!result.ok) {
    const cause = result.error.cause
    if (cause instanceof ZPayError) throw new TRPCError({ code: STATUS_TO_CODE[cause.status] ?? 'INTERNAL_SERVER_ERROR', message: cause.message, cause })
  }
  return result
})

export const router = t.router
export const publicProcedure = t.procedure.use(errorMapper)

export const authedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.user || !ctx.session) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sign in to continue' })
  return next({ ctx: { ...ctx, user: ctx.user, session: ctx.session } })
})

/** Resolves the active store (cookie or first membership) and the caller's role. */
export const storeProcedure = authedProcedure.use(async ({ ctx, next }) => {
  let storeId = ctx.storeId
  if (!storeId) storeId = (await listStoresForUser(ctx.user.id))[0]?.storeId ?? null
  if (!storeId) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Create a store first' })
  const membership = await getMembership(ctx.user.id, storeId).catch(async () => {
    const fallback = (await listStoresForUser(ctx.user.id))[0]
    if (!fallback) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Create a store first' })
    return getMembership(ctx.user.id, fallback.storeId)
  })
  const zctx: Ctx = { storeId: membership.storeId, livemode: ctx.livemode, actor: { type: 'user', userId: ctx.user.id, role: membership.role as Role }, ip: ctx.meta.ip }
  return next({ ctx: { ...ctx, zctx, store: membership.store, role: membership.role as Role } })
})

export const adminProcedure = authedProcedure.use(({ ctx, next }) => {
  if (!ctx.user.isServerAdmin) throw new TRPCError({ code: 'FORBIDDEN', message: 'Server administrators only' })
  return next({ ctx: { ...ctx, admin: { userId: ctx.user.id, isServerAdmin: true } } })
})
