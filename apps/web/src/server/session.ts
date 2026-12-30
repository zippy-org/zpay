import 'server-only'
import { cookies, headers } from 'next/headers'
import { getSession, installLifecycle } from '@zpay/core'

installLifecycle()

export const SESSION_COOKIE = 'zpay_session'
export const STORE_COOKIE = 'zpay_store'
export const MODE_COOKIE = 'zpay_mode'

const secure = () => (process.env.ZPAY_PUBLIC_URL ?? '').startsWith('https://')

export const setSessionCookie = async (token: string, maxAgeSeconds = 30 * 86_400) => {
  ;(await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: secure(), path: '/', maxAge: maxAgeSeconds })
}

export const clearSessionCookie = async () => {
  ;(await cookies()).delete(SESSION_COOKIE)
}

export const setPreferenceCookie = async (name: typeof STORE_COOKIE | typeof MODE_COOKIE, value: string) => {
  ;(await cookies()).set(name, value, { httpOnly: false, sameSite: 'lax', secure: secure(), path: '/', maxAge: 365 * 86_400 })
}

export const readSession = async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  const session = await getSession(token)
  return session && !session.twoFactorPending ? { token: token!, session, user: session.user } : null
}

export const requestMeta = async () => {
  const list = await headers()
  return {
    ip: (list.get('x-forwarded-for') ?? '').split(',')[0]!.trim() || list.get('x-real-ip') || '',
    userAgent: list.get('user-agent') ?? '',
  }
}
