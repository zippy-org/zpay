import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { db, type WebhookDelivery } from '@zpay/db'
import { decrypt, encrypt, hmacSha256Hex, safeEqual } from '../lib/encryption'
import { env } from '../lib/env'
import { invalid, notFound } from '../lib/errors'
import { newId, randomBase62 } from '../lib/ids'
import { ORDER_NEWEST, paginate, type PageParams } from '../lib/pagination'
import { audit } from './audit'
import type { Ctx } from './context'
import { emitEvent, EVENT_TYPES } from './events'
import { requirePermission } from './guard'
import { serializeEvent } from './serialize'

export const SIGNATURE_HEADER = 'ZPay-Signature'
/** ≈3 days, 12 attempts (Stripe-like). */
export const RETRY_SCHEDULE_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 5 * 3_600_000, 10 * 3_600_000, 10 * 3_600_000, 10 * 3_600_000, 10 * 3_600_000, 12 * 3_600_000, 12 * 3_600_000]
export const DISABLE_AFTER_MS = 5 * 86_400_000

// ───────────── Signing ─────────────

/** One v1 per active secret: during a rotation both the new and the previous secret sign (Stripe behaviour). */
export const signPayload = (secret: string | string[], payload: string, timestamp = Math.floor(Date.now() / 1000)) =>
  [`t=${timestamp}`, ...(Array.isArray(secret) ? secret : [secret]).map(entry => `v1=${hmacSha256Hex(entry, `${timestamp}.${payload}`)}`)].join(',')

const signingSecrets = (endpoint: { secret: string; previousSecret: string; previousSecretExpiresAt: Date | null }, now = new Date()) => [
  decrypt(endpoint.secret),
  ...(endpoint.previousSecret && endpoint.previousSecretExpiresAt && endpoint.previousSecretExpiresAt > now ? [decrypt(endpoint.previousSecret)] : []),
]

/** Reference verification (also documented for merchants). */
export const verifySignature = (secret: string, payload: string, header: string, toleranceSeconds = 300, now = Math.floor(Date.now() / 1000)) => {
  const parts = Object.fromEntries(header.split(',').map(part => part.split('=') as [string, string]))
  const timestamp = Number(parts.t)
  if (!timestamp || Math.abs(now - timestamp) > toleranceSeconds) return false
  const expected = hmacSha256Hex(secret, `${timestamp}.${payload}`)
  return header
    .split(',')
    .filter(part => part.startsWith('v1='))
    .some(part => safeEqual(part.slice(3), expected))
}

// ───────────── SSRF protection ─────────────

const PRIVATE_V4 = [/^10\./, /^127\./, /^0\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^22[4-9]\./, /^2[3-5]\d\./]
const isPrivateIp = (ip: string): boolean => {
  if (isIP(ip) === 4) return PRIVATE_V4.some(pattern => pattern.test(ip))
  const lower = ip.toLowerCase()
  return lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || (lower.startsWith('::ffff:') && isPrivateIp(lower.replace('::ffff:', '')))
}

export const assertPublicUrl = async (raw: string) => {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw invalid('invalid_url', 'Enter a valid URL', 'url')
  }
  if (!['https:', 'http:'].includes(url.protocol)) throw invalid('invalid_url', 'Webhook URLs must use http(s)', 'url')
  if (env.webhookAllowPrivate) return url
  if (url.protocol !== 'https:' && env.isProduction) throw invalid('insecure_url', 'Use an https:// URL in production', 'url')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw invalid('private_url', 'Webhook URLs must be publicly reachable', 'url')
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map(entry => entry.address)
  if (!addresses.length) throw invalid('unresolvable_url', `Cannot resolve ${host}`, 'url')
  if (addresses.some(isPrivateIp)) throw invalid('private_url', 'Webhook URLs cannot target private networks', 'url')
  return url
}

// ───────────── Endpoints ─────────────

const validateEvents = (events: string[]) => {
  if (!events.length) throw invalid('events_required', 'Select at least one event', 'enabled_events')
  for (const type of events) if (type !== '*' && !(type in EVENT_TYPES)) throw invalid('invalid_event', `Unknown event ${type}`, 'enabled_events')
  return [...new Set(events)]
}

export const createWebhookEndpoint = async (ctx: Ctx, input: { url: string; enabledEvents: string[]; description?: string; metadata?: Record<string, string> }) => {
  requirePermission(ctx, 'developers:write')
  await assertPublicUrl(input.url)
  const secret = `whsec_${randomBase62(40)}`
  const endpoint = await db.webhookEndpoint.create({
    data: {
      id: newId('webhookEndpoint'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      url: input.url,
      description: input.description ?? '',
      enabledEvents: validateEvents(input.enabledEvents),
      secret: encrypt(secret),
      metadata: input.metadata ?? {},
    },
  })
  await audit(ctx, 'webhook_endpoint.created', { type: 'webhook_endpoint', id: endpoint.id }, { url: input.url })
  return { endpoint, secret }
}

export const getWebhookEndpoint = async (ctx: Ctx, id: string) => {
  const endpoint = await db.webhookEndpoint.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!endpoint) throw notFound('webhook endpoint', id)
  return endpoint
}

export const revealWebhookSecret = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'developers:write')
  return decrypt((await getWebhookEndpoint(ctx, id)).secret)
}

export const listWebhookEndpoints = (ctx: Ctx) => db.webhookEndpoint.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode }, orderBy: { createdAt: 'desc' } })

export const updateWebhookEndpoint = async (ctx: Ctx, id: string, patch: { url?: string; enabledEvents?: string[]; description?: string; status?: 'enabled' | 'disabled' }) => {
  requirePermission(ctx, 'developers:write')
  await getWebhookEndpoint(ctx, id)
  if (patch.url) await assertPublicUrl(patch.url)
  const endpoint = await db.webhookEndpoint.update({
    where: { id },
    data: {
      ...(patch.url ? { url: patch.url } : {}),
      ...(patch.enabledEvents ? { enabledEvents: validateEvents(patch.enabledEvents) } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.status ? { status: patch.status, disabledReason: patch.status === 'disabled' ? 'Disabled manually' : '', ...(patch.status === 'enabled' ? { failingSince: null } : {}) } : {}),
    },
  })
  await audit(ctx, 'webhook_endpoint.updated', { type: 'webhook_endpoint', id }, patch)
  return endpoint
}

/** The previous secret keeps signing for `graceHours` so receivers can deploy the new one without downtime. */
export const rotateWebhookSecret = async (ctx: Ctx, id: string, graceHours = 24) => {
  requirePermission(ctx, 'developers:write')
  const endpoint = await getWebhookEndpoint(ctx, id)
  const secret = `whsec_${randomBase62(40)}`
  await db.webhookEndpoint.update({
    where: { id },
    data: { secret: encrypt(secret), previousSecret: graceHours > 0 ? endpoint.secret : '', previousSecretExpiresAt: graceHours > 0 ? new Date(Date.now() + graceHours * 3_600_000) : null },
  })
  await audit(ctx, 'webhook_endpoint.secret_rotated', { type: 'webhook_endpoint', id })
  return secret
}

export const deleteWebhookEndpoint = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'developers:write')
  await getWebhookEndpoint(ctx, id)
  await db.webhookEndpoint.delete({ where: { id } })
  await audit(ctx, 'webhook_endpoint.deleted', { type: 'webhook_endpoint', id })
}

export const listDeliveries = async (ctx: Ctx, endpointId: string, params: PageParams & { status?: string } = {}) => {
  await getWebhookEndpoint(ctx, endpointId)
  return paginate(params, args =>
    db.webhookDelivery.findMany({ where: { endpointId, ...(params.status ? { status: params.status } : {}) }, include: { event: true }, orderBy: ORDER_NEWEST, ...args }),
  )
}

/** Re-sends an event to an endpoint (new delivery, immediate). */
export const redeliver = async (ctx: Ctx, deliveryId: string) => {
  requirePermission(ctx, 'developers:write')
  const delivery = await db.webhookDelivery.findUnique({ where: { id: deliveryId }, include: { endpoint: true } })
  if (!delivery || delivery.endpoint.storeId !== ctx.storeId || delivery.endpoint.livemode !== ctx.livemode) throw notFound('webhook delivery', deliveryId)
  const created = await db.webhookDelivery.create({ data: { id: newId('webhookDelivery'), endpointId: delivery.endpointId, eventId: delivery.eventId, status: 'pending', nextAttemptAt: new Date() } })
  return attemptDelivery(created.id)
}

export const sendTestEvent = async (ctx: Ctx, endpointId: string) => {
  requirePermission(ctx, 'developers:write')
  const endpoint = await getWebhookEndpoint(ctx, endpointId)
  const event = await db.event.create({
    data: { id: newId('event'), storeId: ctx.storeId, livemode: ctx.livemode, type: 'webhook.test', objectType: 'webhook_endpoint', objectId: endpoint.id, data: { object: 'webhook_endpoint', id: endpoint.id, message: 'Hello from ZPay 👋' } },
  })
  const delivery = await db.webhookDelivery.create({ data: { id: newId('webhookDelivery'), endpointId, eventId: event.id, status: 'pending', nextAttemptAt: new Date() } })
  return attemptDelivery(delivery.id)
}

// ───────────── Delivery (worker) ─────────────

const truncate = (value: string, max = 2_000) => (value.length > max ? `${value.slice(0, max)}…` : value)

export const attemptDelivery = async (deliveryId: string): Promise<WebhookDelivery> => {
  const delivery = await db.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId }, include: { endpoint: true, event: true } })
  const payload = JSON.stringify(serializeEvent(delivery.event))
  const secrets = signingSecrets(delivery.endpoint)
  const timestamp = Math.floor(Date.now() / 1000)
  const started = Date.now()
  let status: number | null = null
  let body = ''
  let error = ''
  try {
    await assertPublicUrl(delivery.endpoint.url)
    const response = await fetch(delivery.endpoint.url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'content-type': 'application/json',
        'user-agent': 'ZPay-Webhooks/1.0 (+https://github.com/zpay)',
        [SIGNATURE_HEADER]: signPayload(secrets, payload, timestamp),
        'ZPay-Event-Id': delivery.event.id,
        'ZPay-Event-Type': delivery.event.type,
        'ZPay-Delivery-Id': delivery.id,
      },
      body: payload,
    })
    status = response.status
    body = truncate(await response.text().catch(() => ''))
  } catch (cause) {
    error = (cause as Error).message
  }
  const ok = status !== null && status >= 200 && status < 300
  const attempts = delivery.attempts + 1
  const retryIn = RETRY_SCHEDULE_MS[attempts - 1]
  const updated = await db.webhookDelivery.update({
    where: { id: delivery.id },
    data: {
      attempts,
      lastAttemptAt: new Date(),
      responseStatus: status,
      responseBody: body,
      durationMs: Date.now() - started,
      error: ok ? '' : error || `HTTP ${status}`,
      status: ok ? 'succeeded' : retryIn === undefined ? 'failed' : 'pending',
      nextAttemptAt: ok || retryIn === undefined ? null : new Date(Date.now() + retryIn),
    },
  })
  if (ok && delivery.endpoint.failingSince) await db.webhookEndpoint.update({ where: { id: delivery.endpointId }, data: { failingSince: null } })
  if (!ok) {
    const failingSince = delivery.endpoint.failingSince ?? new Date()
    if (!delivery.endpoint.failingSince) await db.webhookEndpoint.update({ where: { id: delivery.endpointId }, data: { failingSince } })
    if (Date.now() - failingSince.getTime() > DISABLE_AFTER_MS && delivery.endpoint.status === 'enabled') {
      await db.webhookEndpoint.update({ where: { id: delivery.endpointId }, data: { status: 'disabled', disabledReason: `Failing for more than 5 days (last error: ${error || `HTTP ${status}`})` } })
      await db.notification.create({
        data: { id: newId('notification'), storeId: delivery.endpoint.storeId, livemode: delivery.endpoint.livemode, type: 'webhook.disabled', title: 'Webhook endpoint disabled', body: `${delivery.endpoint.url} kept failing for 5 days.`, link: `/dashboard/developers/webhooks/${delivery.endpointId}` },
      })
    }
  }
  return updated
}

/** Claims due deliveries with an optimistic lock so several workers never double-send. */
export const processWebhookDeliveries = async (batch = 25) => {
  const due = await db.webhookDelivery.findMany({ where: { status: 'pending', nextAttemptAt: { lte: new Date() } }, orderBy: { nextAttemptAt: 'asc' }, take: batch, select: { id: true, nextAttemptAt: true } })
  let sent = 0
  await Promise.all(
    due.map(async delivery => {
      const claimed = await db.webhookDelivery.updateMany({ where: { id: delivery.id, status: 'pending', nextAttemptAt: delivery.nextAttemptAt }, data: { nextAttemptAt: new Date(Date.now() + 60_000) } })
      if (claimed.count !== 1) return
      await attemptDelivery(delivery.id)
      sent++
    }),
  )
  return sent
}

export { emitEvent }
