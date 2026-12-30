import { randomUUID } from 'node:crypto'
import { ZodError } from 'zod'
import * as core from '@zpay/core'
import { camelize } from './case'
import { matchRoute } from './routes'
import { parseFormBody } from './form'

core.installLifecycle()

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body, (_, value) => (typeof value === 'bigint' ? value.toString() : value), 2), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', ...headers },
  })

const errorBody = (type: string, code: string, message: string, param?: string) => ({ error: { type, code, message, ...(param ? { param } : {}) } })

/** Token bucket per API key (per process): 100 requests / second, burst 200. */
const buckets = new Map<string, { tokens: number; at: number }>()
const allow = (key: string) => {
  const now = Date.now()
  const bucket = buckets.get(key) ?? { tokens: 200, at: now }
  bucket.tokens = Math.min(200, bucket.tokens + ((now - bucket.at) / 1000) * 100)
  bucket.at = now
  if (bucket.tokens < 1) {
    buckets.set(key, bucket)
    return false
  }
  bucket.tokens -= 1
  buckets.set(key, bucket)
  return true
}

const extractKey = (request: Request) => {
  const header = request.headers.get('authorization') ?? ''
  if (header.startsWith('Bearer ')) return header.slice(7).trim()
  if (header.startsWith('Basic ')) return Buffer.from(header.slice(6), 'base64').toString('utf8').split(':')[0]?.trim() ?? ''
  return ''
}

export const handleApiRequest = async (request: Request, pathSegments: string[]): Promise<Response> => {
  const started = Date.now()
  const requestId = `req_${randomUUID().replace(/-/g, '').slice(0, 24)}`
  const path = `/${pathSegments.join('/')}`
  const method = request.method.toUpperCase()
  const baseHeaders = { 'Request-Id': requestId }
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, idempotency-key', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS' } })
  }
  const match = matchRoute(method, path)
  if (!match) return json(404, errorBody('invalid_request_error', 'route_not_found', `Unrecognized request URL (${method} /v1${path})`), baseHeaders)

  let auth: core.ApiAuth
  try {
    auth = await core.authenticateApiKey(extractKey(request))
  } catch {
    return json(401, errorBody('authentication_error', 'invalid_api_key', 'Invalid API key. Use "Authorization: Bearer sk_…"'), baseHeaders)
  }
  const log = (status: number, error = '') =>
    core.logApiRequest({ storeId: auth.ctx.storeId, livemode: auth.ctx.livemode, apiKeyId: auth.apiKeyId, method, path: `/v1${path}`, status, durationMs: Date.now() - started, ip: (request.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim(), requestId, idempotencyKey: request.headers.get('idempotency-key') ?? '', error })

  if (!allow(auth.apiKeyId)) {
    void log(429, 'rate_limited')
    return json(429, errorBody('rate_limit_error', 'rate_limited', 'Too many requests'), { ...baseHeaders, 'retry-after': '1' })
  }
  if (auth.keyType === 'publishable' && !match.route.publishable) {
    void log(403, 'publishable_key')
    return json(403, errorBody('permission_error', 'publishable_key', 'Publishable keys can only create checkout sessions. Use a secret key on your server.'), baseHeaders)
  }

  let raw = ''
  let body: Record<string, unknown> = {}
  if (method === 'POST') {
    raw = await request.text()
    if (raw && (request.headers.get('content-type') ?? '').includes('application/x-www-form-urlencoded')) {
      body = parseFormBody(raw)
    } else if (raw) {
      try {
        body = JSON.parse(raw)
      } catch {
        void log(400, 'invalid_json')
        return json(400, errorBody('invalid_request_error', 'invalid_json', 'The request body must be JSON or form-encoded'), baseHeaders)
      }
    }
  }

  const idempotencyKey = method === 'POST' ? request.headers.get('idempotency-key') : null
  const hash = idempotencyKey ? core.requestHash(method, path, raw) : ''
  try {
    if (idempotencyKey) {
      const replay = await core.findIdempotentResponse(auth.apiKeyId, idempotencyKey, hash)
      if (replay) {
        void log(replay.status)
        return json(replay.status, replay.body, { ...baseHeaders, 'Idempotent-Replayed': 'true' })
      }
    }
    if (match.route.body) match.route.body.parse(body)
    if (match.route.permission && auth.keyType !== 'publishable') core.requirePermission(auth.ctx, match.route.permission)
    const result = await match.route.handler({ ctx: auth.ctx, params: match.params, body: camelize(body) as Record<string, unknown>, query: new URL(request.url).searchParams, keyType: auth.keyType })
    if (idempotencyKey) await core.storeIdempotentResponse(auth.apiKeyId, idempotencyKey, hash, 200, JSON.parse(JSON.stringify(result, (_, value) => (typeof value === 'bigint' ? value.toString() : value))))
    void log(200)
    return json(200, result, baseHeaders)
  } catch (error) {
    if (error instanceof ZodError) {
      const issue = error.issues[0]!
      void log(400, issue.message)
      return json(400, errorBody('invalid_request_error', 'parameter_invalid', `${issue.path.join('.')}: ${issue.message}`, issue.path.join('.')), baseHeaders)
    }
    if (error instanceof core.ZPayError) {
      void log(error.status, error.message)
      return json(error.status, { error: error.toJSON() }, baseHeaders)
    }
    console.error(`API ${method} ${path}`, error)
    void log(500, (error as Error).message)
    return json(500, errorBody('api_error', 'internal_error', 'An unexpected error occurred', undefined), baseHeaders)
  }
}
