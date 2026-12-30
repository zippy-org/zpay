import bcrypt from 'bcryptjs'
import { authenticator } from 'otplib'
import { db } from '@zpay/db'
import { decrypt, encrypt, sha256Hex } from '../lib/encryption'
import { conflict, invalid, unauthenticated, ZPayError } from '../lib/errors'
import { newId, newToken, randomBase62 } from '../lib/ids'
import { appUrl, queueEmail } from './emails'
import { getServerSetting } from './server'

authenticator.options = { window: 1 }

const SESSION_DAYS = 30
const MAX_FAILURES = 8
const FAILURE_WINDOW_MS = 15 * 60_000

export const hashPassword = (password: string) => bcrypt.hash(password, 12)
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash)

export const validatePassword = (password: string) => {
  if (password.length < 10) throw invalid('weak_password', 'Use at least 10 characters', 'password')
  if (password.length > 200) throw invalid('weak_password', 'Password too long', 'password')
}

const normalizeEmail = (email: string) => email.trim().toLowerCase()

export const isRegistrationOpen = async () => {
  const users = await db.user.count()
  if (users === 0) return true
  const setting = await getServerSetting<{ open: boolean }>('registration')
  return setting?.open ?? false
}

export const register = async (input: { email: string; password: string; name?: string }) => {
  const email = normalizeEmail(input.email)
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw invalid('invalid_email', 'Enter a valid email address', 'email')
  validatePassword(input.password)
  const pendingInvite = await db.invitation.findFirst({ where: { email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } })
  if (!pendingInvite && !(await isRegistrationOpen())) {
    throw new ZPayError('permission_error', 'registration_closed', 'Registration is closed on this server. Ask an administrator for an invitation.')
  }
  if (await db.user.findUnique({ where: { email } })) throw conflict('email_taken', 'An account already exists for this email')
  const isFirst = (await db.user.count()) === 0
  // Fresh installs: only the operator's address may claim the administrator account.
  const adminEmail = process.env.ZPAY_ADMIN_EMAIL ? normalizeEmail(process.env.ZPAY_ADMIN_EMAIL) : ''
  if (isFirst && adminEmail && email !== adminEmail) throw new ZPayError('permission_error', 'admin_email_required', 'This server is waiting for its administrator to sign up with the address configured at install time.')
  return db.user.create({
    data: { id: newId('user'), email, name: input.name?.trim() ?? '', passwordHash: await hashPassword(input.password), isServerAdmin: isFirst },
  })
}

const recentFailures = async (key: string) =>
  db.loginAttempt.count({ where: { key, success: false, createdAt: { gt: new Date(Date.now() - FAILURE_WINDOW_MS) } } })

export type SessionResult = { token: string; twoFactorRequired: boolean; userId: string }

export const login = async (input: { email: string; password: string; ip?: string; userAgent?: string }): Promise<SessionResult> => {
  const email = normalizeEmail(input.email)
  const keys = [`email:${email}`, ...(input.ip ? [`ip:${input.ip}`] : [])]
  for (const key of keys) {
    if ((await recentFailures(key)) >= MAX_FAILURES) {
      throw new ZPayError('rate_limit_error', 'too_many_attempts', 'Too many failed attempts. Try again in 15 minutes.')
    }
  }
  const user = await db.user.findUnique({ where: { email } })
  const ok = user && !user.disabledAt && (await verifyPassword(input.password, user.passwordHash))
  await db.loginAttempt.createMany({ data: keys.map(key => ({ id: newId('loginAttempt'), key, success: Boolean(ok) })) })
  if (!ok || !user) throw unauthenticated('Incorrect email or password')
  const token = newToken()
  await db.session.create({
    data: {
      id: sha256Hex(token),
      userId: user.id,
      twoFactorPending: user.totpEnabled,
      ip: input.ip ?? '',
      userAgent: (input.userAgent ?? '').slice(0, 300),
      expiresAt: new Date(Date.now() + (user.totpEnabled ? 10 * 60_000 : SESSION_DAYS * 86_400_000)),
    },
  })
  return { token, twoFactorRequired: user.totpEnabled, userId: user.id }
}

export const verifySecondFactor = async (token: string, code: string) => {
  const session = await db.session.findUnique({ where: { id: sha256Hex(token) }, include: { user: true } })
  if (!session || !session.twoFactorPending || session.expiresAt < new Date()) throw unauthenticated('Your sign-in expired. Start again.')
  const key = `2fa:${session.userId}`
  if ((await recentFailures(key)) >= MAX_FAILURES) throw new ZPayError('rate_limit_error', 'too_many_attempts', 'Too many attempts. Try again later.')
  const cleaned = code.replace(/\s+/g, '')
  const secret = session.user.totpSecret ? decrypt(session.user.totpSecret) : ''
  let valid = /^\d{6}$/.test(cleaned) && secret !== '' && authenticator.check(cleaned, secret)
  if (!valid) {
    const hashed = sha256Hex(cleaned.toUpperCase())
    if (session.user.recoveryCodes.includes(hashed)) {
      valid = true
      await db.user.update({ where: { id: session.userId }, data: { recoveryCodes: session.user.recoveryCodes.filter(entry => entry !== hashed) } })
    }
  }
  await db.loginAttempt.create({ data: { id: newId('loginAttempt'), key, success: valid } })
  if (!valid) throw unauthenticated('Invalid code')
  await db.session.update({ where: { id: session.id }, data: { twoFactorPending: false, expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) } })
}

export const getSession = async (token: string | undefined | null) => {
  if (!token) return null
  const session = await db.session.findUnique({ where: { id: sha256Hex(token) }, include: { user: true } })
  if (!session || session.expiresAt < new Date() || session.user.disabledAt) return null
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) {
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined)
  }
  return session
}

export const createSessionForUser = async (userId: string, meta: { ip?: string; userAgent?: string } = {}) => {
  const token = newToken()
  await db.session.create({
    data: { id: sha256Hex(token), userId, ip: meta.ip ?? '', userAgent: meta.userAgent ?? '', expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) },
  })
  return token
}

export const logout = (token: string) => db.session.deleteMany({ where: { id: sha256Hex(token) } })

export const listSessions = (userId: string) => db.session.findMany({ where: { userId, twoFactorPending: false, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' } })

export const revokeSession = (userId: string, sessionId: string) => db.session.deleteMany({ where: { userId, id: sessionId } })

export const revokeOtherSessions = (userId: string, keepToken: string) => db.session.deleteMany({ where: { userId, id: { not: sha256Hex(keepToken) } } })

export const changePassword = async (userId: string, current: string, next: string, keepToken?: string) => {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } })
  if (!(await verifyPassword(current, user.passwordHash))) throw invalid('incorrect_password', 'Current password is incorrect', 'current')
  validatePassword(next)
  await db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } })
  if (keepToken) await revokeOtherSessions(userId, keepToken)
}

export const updateProfile = (userId: string, patch: { name?: string; locale?: string }) =>
  db.user.update({ where: { id: userId }, data: { ...(patch.name !== undefined ? { name: patch.name.trim() } : {}), ...(patch.locale ? { locale: patch.locale } : {}) } })

export const requestPasswordReset = async (emailInput: string) => {
  const email = normalizeEmail(emailInput)
  const user = await db.user.findUnique({ where: { email } })
  if (!user) return // never reveal whether an account exists
  const token = newToken()
  await db.passwordReset.create({ data: { id: sha256Hex(token), userId: user.id, expiresAt: new Date(Date.now() + 60 * 60_000) } })
  await queueEmail(email, {
    subject: 'Reset your ZPay password',
    heading: 'Reset your password',
    paragraphs: ['Someone asked to reset the password of your ZPay account. The link is valid for one hour.', 'If it was not you, ignore this email: your password stays the same.'],
    action: { label: 'Choose a new password', url: appUrl(`/reset-password/${token}`) },
  })
}

export const resetPassword = async (token: string, password: string) => {
  const reset = await db.passwordReset.findUnique({ where: { id: sha256Hex(token) } })
  if (!reset || reset.usedAt || reset.expiresAt < new Date()) throw invalid('invalid_token', 'This reset link is invalid or expired')
  validatePassword(password)
  await db.$transaction([
    db.user.update({ where: { id: reset.userId }, data: { passwordHash: await hashPassword(password) } }),
    db.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
    db.session.deleteMany({ where: { userId: reset.userId } }),
  ])
}

export const startTotpSetup = async (userId: string) => {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } })
  if (user.totpEnabled) throw conflict('totp_enabled', 'Two-factor authentication is already enabled')
  const secret = authenticator.generateSecret()
  await db.user.update({ where: { id: userId }, data: { totpSecret: encrypt(secret) } })
  return { secret, otpauthUrl: authenticator.keyuri(user.email, 'ZPay', secret) }
}

export const confirmTotpSetup = async (userId: string, code: string) => {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } })
  if (!user.totpSecret || !authenticator.check(code.replace(/\s+/g, ''), decrypt(user.totpSecret))) throw invalid('invalid_code', 'That code is not valid. Check your authenticator clock.', 'code')
  const recoveryCodes = Array.from({ length: 10 }, () => `${randomBase62(5)}-${randomBase62(5)}`.toUpperCase())
  await db.user.update({ where: { id: userId }, data: { totpEnabled: true, recoveryCodes: recoveryCodes.map(entry => sha256Hex(entry)) } })
  return { recoveryCodes }
}

export const disableTotp = async (userId: string, password: string) => {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } })
  if (!(await verifyPassword(password, user.passwordHash))) throw invalid('incorrect_password', 'Password is incorrect', 'password')
  await db.user.update({ where: { id: userId }, data: { totpEnabled: false, totpSecret: null, recoveryCodes: [] } })
}
