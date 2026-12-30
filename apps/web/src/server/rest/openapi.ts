import { zodToJsonSchema } from 'zod-to-json-schema'
import { env, EVENT_TYPES } from '@zpay/core'
import { ROUTES } from './routes'

const GUIDE = `ZPay is a **self-hosted, non-custodial crypto payment processor** with a Stripe-compatible developer experience.

## Authentication
Send your secret key as a bearer token: \`Authorization: Bearer sk_live_…\`. Keys starting with \`sk_test_\` operate on **test mode** data (testnets + payment simulator). Restricted keys (\`rk_\`) carry scopes; publishable keys (\`pk_\`) can only create checkout sessions from existing prices.

## Conventions
- Amounts are **decimal strings** (\`"49.90"\`). Crypto amounts also expose \`amount_atomic\` (satoshis, wei…).
- Timestamps are Unix seconds. Lists return \`{ object: "list", data, has_more }\`; paginate with \`limit\` and \`starting_after\`.
- Errors: \`{ "error": { "type", "code", "message", "param" } }\` with the matching HTTP status.
- Send an \`Idempotency-Key\` header on POST requests to safely retry.

## Accepting a payment
1. \`POST /v1/checkout/sessions\` (or \`POST /v1/invoices\`) and redirect the customer to the returned \`url\` / \`hosted_url\`.
2. Listen for \`invoice.paid\` / \`checkout.session.completed\` webhooks.
3. White-label: call \`POST /v1/invoices/{id}/quote\` with an asset to get the address, amount and payment URI, and render your own UI.

## Webhooks
Each delivery carries \`ZPay-Signature: t=<unix>,v1=<hex>\` where \`v1 = HMAC_SHA256(secret, "<t>.<raw body>")\` — the same scheme as Stripe, so existing verification code works. Reject timestamps older than 5 minutes. Failed deliveries are retried for ~3 days with exponential backoff; events may arrive more than once: deduplicate on \`event.id\`.

\`\`\`js
import crypto from 'node:crypto'
export function verify(rawBody, header, secret) {
  const parts = Object.fromEntries(header.split(',').map(p => p.split('=')))
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false
  const expected = crypto.createHmac('sha256', secret).update(parts.t + '.' + rawBody).digest('hex')
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1))
}
\`\`\`

Event types: ${Object.keys(EVENT_TYPES).map(type => `\`${type}\``).join(', ')}.

## Embedding
\`<script src="${'{ZPAY_URL}'}/zpay.js"></script>\` then \`ZPay.open('https://…/c/cs_…')\` opens the hosted checkout in a modal; \`ZPay.button(el, { link: '…' })\` renders a pay button.
`

export const buildOpenApi = () => {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const route of ROUTES) {
    const openPath = `/v1${route.path.replace(/:([a-z_]+)/g, '{$1}')}`
    const parameters = [...route.path.matchAll(/:([a-z_]+)/g)].map(match => ({ name: match[1], in: 'path', required: true, schema: { type: 'string' } }))
    const operation: Record<string, unknown> = {
      tags: [route.tag],
      summary: route.summary,
      operationId: `${route.method.toLowerCase()}${route.path.replace(/[/:_]+([a-z])/g, (_, char: string) => char.toUpperCase())}`,
      parameters: [...parameters, ...(route.method === 'GET' && !route.path.includes(':') ? [{ name: 'limit', in: 'query', schema: { type: 'integer', maximum: 100 } }, { name: 'starting_after', in: 'query', schema: { type: 'string' } }] : [])],
      security: [{ bearerAuth: [] }],
      responses: {
        200: { description: 'Success', content: { 'application/json': { schema: { type: 'object' } } } },
        400: { $ref: '#/components/responses/Error' },
        401: { $ref: '#/components/responses/Error' },
        404: { $ref: '#/components/responses/Error' },
      },
    }
    if (route.body) operation.requestBody = { required: true, content: { 'application/json': { schema: zodToJsonSchema(route.body, { target: 'openApi3', $refStrategy: 'none' }) } } }
    if (route.method === 'POST') (operation.parameters as unknown[]).push({ name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } })
    paths[openPath] = { ...(paths[openPath] ?? {}), [route.method.toLowerCase()]: operation }
  }
  return {
    openapi: '3.1.0',
    info: { title: 'ZPay API', version: '2026-10-17', description: GUIDE.replace('{ZPAY_URL}', env.publicUrl) },
    servers: [{ url: `${env.publicUrl}/api` }],
    tags: [...new Set(ROUTES.map(route => route.tag))].map(name => ({ name })),
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', description: 'sk_live_…, sk_test_…, rk_… or pk_…' } },
      responses: {
        Error: {
          description: 'Error',
          content: { 'application/json': { schema: { type: 'object', properties: { error: { type: 'object', properties: { type: { type: 'string' }, code: { type: 'string' }, message: { type: 'string' }, param: { type: 'string' } } } } } } },
        },
      },
    },
  }
}
