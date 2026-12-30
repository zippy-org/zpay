import { createHash } from 'node:crypto'
import { db } from '@zpay/db'
import { sha256Hex } from '../lib/encryption'
import { invalid, notFound, unauthenticated } from '../lib/errors'
import { newId, randomBase62 } from '../lib/ids'
import { audit } from './audit'
import { API_SCOPES, type Ctx, type Permission } from './context'
import { requirePermission } from './guard'

export type ApiKeyType = 'secret' | 'restricted' | 'publishable'

const PREFIX: Record<ApiKeyType, string> = { secret: 'sk', restricted: 'rk', publishable: 'pk' }

export const createApiKey = async (ctx: Ctx, input: { type: ApiKeyType; name?: string; scopes?: string[]; expiresAt?: Date | null }) => {
  requirePermission(ctx, 'developers:write')
  let scopes: string[]
  if (input.type === 'secret') scopes = ['*']
  else if (input.type === 'publishable') scopes = ['checkout:create']
  else {
    scopes = (input.scopes ?? []).filter(scope => (API_SCOPES as string[]).includes(scope))
    if (!scopes.length) throw invalid('scopes_required', 'Select at least one permission', 'scopes')
  }
  const token = `${PREFIX[input.type]}_${ctx.livemode ? 'live' : 'test'}_${randomBase62(40)}`
  const key = await db.apiKey.create({
    data: {
      id: newId('apiKey'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      type: input.type,
      name: input.name?.trim() ?? '',
      prefix: `${token.slice(0, 12)}…${token.slice(-4)}`,
      keyHash: sha256Hex(token),
      token: input.type === 'publishable' ? token : '',
      scopes,
      expiresAt: input.expiresAt ?? null,
      createdById: ctx.actor.type === 'user' ? ctx.actor.userId : null,
    },
  })
  await audit(ctx, 'api_key.created', { type: 'api_key', id: key.id }, { type: input.type, scopes })
  return { key, token }
}

export const listApiKeys = (ctx: Ctx) => db.apiKey.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode, revokedAt: null }, orderBy: { createdAt: 'desc' } })

export const revokeApiKey = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'developers:write')
  const key = await db.apiKey.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!key) throw notFound('API key', id)
  await db.apiKey.update({ where: { id }, data: { revokedAt: new Date() } })
  await audit(ctx, 'api_key.revoked', { type: 'api_key', id })
}

/** Replaces a key: the old one keeps working for `graceHours` so deployments can roll over. */
export const rollApiKey = async (ctx: Ctx, id: string, graceHours = 0) => {
  requirePermission(ctx, 'developers:write')
  const key = await db.apiKey.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode, revokedAt: null } })
  if (!key) throw notFound('API key', id)
  const created = await createApiKey(ctx, { type: key.type as ApiKeyType, name: key.name, scopes: key.scopes })
  await db.apiKey.update({ where: { id }, data: graceHours > 0 ? { expiresAt: new Date(Date.now() + graceHours * 3_600_000) } : { revokedAt: new Date() } })
  return created
}

export type ApiAuth = { ctx: Ctx; keyType: ApiKeyType; apiKeyId: string }

export const authenticateApiKey = async (token: string): Promise<ApiAuth> => {
  if (!/^(sk|rk|pk)_(live|test)_[0-9A-Za-z]{20,}$/.test(token)) throw unauthenticated('Invalid API key')
  const key = await db.apiKey.findUnique({ where: { keyHash: sha256Hex(token) } })
  if (!key || key.revokedAt || (key.expiresAt && key.expiresAt < new Date())) throw unauthenticated('Invalid API key')
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) await db.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined)
  return {
    ctx: { storeId: key.storeId, livemode: key.livemode, actor: { type: 'api_key', apiKeyId: key.id, scopes: key.scopes } },
    keyType: key.type as ApiKeyType,
    apiKeyId: key.id,
  }
}

// ───────────── Idempotency ─────────────

export const requestHash = (method: string, path: string, body: string) => createHash('sha256').update(`${method} ${path}\n${body}`).digest('hex')

export const findIdempotentResponse = async (apiKeyId: string, key: string, hash: string) => {
  const existing = await db.idempotencyKey.findUnique({ where: { apiKeyId_key: { apiKeyId, key } } })
  if (!existing) return null
  if (existing.requestHash !== hash) throw invalid('idempotency_key_reused', 'This Idempotency-Key was used with different parameters')
  return { status: existing.responseStatus, body: existing.responseBody }
}

export const storeIdempotentResponse = (apiKeyId: string, key: string, hash: string, status: number, body: unknown) =>
  db.idempotencyKey
    .create({ data: { id: newId('idempotency'), apiKeyId, key, requestHash: hash, responseStatus: status, responseBody: body as object } })
    .catch(() => undefined)

export const purgeIdempotencyKeys = () => db.idempotencyKey.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 24 * 3_600_000) } } })

/** API request logs are kept 30 days (shown in Developers → Logs). */
export const API_LOG_RETENTION_DAYS = 30
export const purgeApiRequestLogs = () => db.apiRequestLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - API_LOG_RETENTION_DAYS * 86_400_000) } } })

export const logApiRequest = (entry: { storeId: string; livemode: boolean; apiKeyId?: string; method: string; path: string; status: number; durationMs: number; ip?: string; requestId: string; idempotencyKey?: string; error?: string }) =>
  db.apiRequestLog.create({ data: { id: newId('requestLog'), ...entry, ip: entry.ip ?? '', idempotencyKey: entry.idempotencyKey ?? '', error: entry.error ?? '' } }).catch(() => undefined)

export const listApiRequestLogs = (ctx: Ctx, params: { limit?: number; status?: 'success' | 'error'; path?: string } = {}) =>
  db.apiRequestLog.findMany({
    where: {
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      ...(params.status === 'error' ? { status: { gte: 400 } } : params.status === 'success' ? { status: { lt: 400 } } : {}),
      ...(params.path ? { path: { contains: params.path } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(params.limit ?? 100, 500),
  })

export const SCOPE_LABELS: Record<Permission | 'checkout:create', string> = {
  'payments:read': 'Read invoices & payments',
  'payments:write': 'Create invoices & checkout sessions',
  'refunds:write': 'Create refunds',
  'catalog:write': 'Manage products, prices, coupons & links',
  'customers:write': 'Manage customers & balances',
  'subscriptions:write': 'Manage subscriptions',
  'wallets:write': 'Manage wallets',
  'payouts:write': 'Manage payouts',
  'branding:write': 'Manage checkout themes',
  'developers:write': 'Manage webhooks',
  'settings:write': 'Change store settings',
  'team:write': 'Manage team members',
  'store:delete': 'Delete the store',
  'checkout:create': 'Create checkout sessions from existing prices',
}
