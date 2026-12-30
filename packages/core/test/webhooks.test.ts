import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { db } from '@zpay/db'
import { createWebhookEndpoint, rotateWebhookSecret, sendTestEvent, verifySignature } from '../src'
import { setupStore } from './fixtures'

const received: Array<{ headers: IncomingMessage['headers']; body: string }> = []
const server = createServer((request, response) => {
  let body = ''
  request.on('data', chunk => (body += chunk))
  request.on('end', () => (received.push({ headers: request.headers, body }), response.writeHead(200).end('ok')))
})

beforeAll(() => new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)))
afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

const last = () => received.at(-1)!
const signature = () => String(last().headers['zpay-signature'])

describe('webhook secret rotation', () => {
  it('signs with both secrets during the grace period, then only with the new one', async () => {
    const { test: ctx } = await setupStore()
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`
    const { endpoint, secret: oldSecret } = await createWebhookEndpoint(ctx, { url, enabledEvents: ['*'] })

    expect((await sendTestEvent(ctx, endpoint.id)).status).toBe('succeeded')
    expect(signature().match(/v1=/g)).toHaveLength(1)
    expect(verifySignature(oldSecret, last().body, signature())).toBe(true)

    const newSecret = await rotateWebhookSecret(ctx, endpoint.id, 24)
    await sendTestEvent(ctx, endpoint.id)
    expect(signature().match(/v1=/g)).toHaveLength(2)
    expect(verifySignature(oldSecret, last().body, signature())).toBe(true)
    expect(verifySignature(newSecret, last().body, signature())).toBe(true)

    await db.webhookEndpoint.update({ where: { id: endpoint.id }, data: { previousSecretExpiresAt: new Date(Date.now() - 1000) } })
    await sendTestEvent(ctx, endpoint.id)
    expect(verifySignature(newSecret, last().body, signature())).toBe(true)
    expect(verifySignature(oldSecret, last().body, signature())).toBe(false)
  })
})
