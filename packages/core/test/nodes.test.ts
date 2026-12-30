import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findAsset } from '../src/assets'
import { LightningNode, LightningScanner, type LightningConfig } from '../src/chains/adapters/lightning'
import { MoneroScanner } from '../src/chains/adapters/monero'
import type { WatchTarget } from '../src/chains/types'

/**
 * Lightning (LND / Core Lightning / LNbits) and monero-wallet-rpc adapters against
 * local mock servers that reproduce the real APIs' request and response shapes.
 */

type Handler = (request: IncomingMessage, body: string, response: ServerResponse) => void
const requests: Array<{ method: string; url: string; headers: IncomingMessage['headers']; body: string }> = []
let handler: Handler = (_request, _body, response) => response.writeHead(404).end()
const server = createServer((request, response) => {
  let body = ''
  request.on('data', chunk => (body += chunk))
  request.on('end', () => {
    requests.push({ method: request.method!, url: request.url!, headers: request.headers, body })
    handler(request, body, response)
  })
})
const json = (response: ServerResponse, value: unknown, status = 200) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
let base = ''

beforeAll(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

const target = (asset: string, extra: Record<string, unknown>, memo = ''): WatchTarget => ({ optionId: 'opt_1', asset: findAsset(asset)!, address: 'dest', memo, createdAt: new Date(), baselineAtomic: 0n, extra })

const HASH_HEX = 'aa'.repeat(32)
const HASH_B64 = Buffer.from(HASH_HEX, 'hex').toString('base64')

describe('Lightning nodes', () => {
  const cases: Array<{ name: string; config: () => LightningConfig; header: [string, string]; mock: Handler }> = [
    {
      name: 'LND REST',
      config: () => ({ implementation: 'lnd', url: base, macaroon: 'mac123' }),
      header: ['grpc-metadata-macaroon', 'mac123'],
      mock: (request, body, response) => {
        if (request.url === '/v1/invoices') return json(response, { r_hash: HASH_B64, payment_request: 'lnbc10u1lnd', expect: JSON.parse(body).value_msat })
        if (request.url === `/v1/invoice/${HASH_HEX}`) return json(response, { state: 'SETTLED', amt_paid_msat: '1000000', settle_date: '1700000000' })
        if (request.url === '/v1/getinfo') return json(response, { alias: 'my-lnd', block_height: 860000 })
        response.writeHead(404).end()
      },
    },
    {
      name: 'Core Lightning (clnrest)',
      config: () => ({ implementation: 'cln', url: base, rune: 'rune123' }),
      header: ['rune', 'rune123'],
      mock: (request, _body, response) => {
        if (request.url === '/v1/invoice') return json(response, { bolt11: 'lnbc10u1cln', payment_hash: HASH_HEX })
        if (request.url === '/v1/listinvoices') return json(response, { invoices: [{ status: 'paid', amount_received_msat: 1_000_000, paid_at: 1700000000 }] })
        if (request.url === '/v1/getinfo') return json(response, { alias: 'my-cln', blockheight: 860001 })
        response.writeHead(404).end()
      },
    },
    {
      name: 'LNbits',
      config: () => ({ implementation: 'lnbits', url: base, apiKey: 'key123' }),
      header: ['x-api-key', 'key123'],
      mock: (request, _body, response) => {
        if (request.method === 'POST' && request.url === '/api/v1/payments') return json(response, { payment_hash: HASH_HEX, payment_request: 'lnbc10u1lnbits' })
        if (request.url === `/api/v1/payments/${HASH_HEX}`) return json(response, { paid: true, details: { amount: 1_000_000 } })
        if (request.url === '/api/v1/wallet') return json(response, { name: 'my-lnbits' })
        response.writeHead(404).end()
      },
    },
  ]

  for (const entry of cases) {
    it(`${entry.name}: creates an invoice, detects settlement, reports health`, async () => {
      handler = entry.mock
      requests.length = 0
      const node = new LightningNode(entry.config())
      const invoice = await node.createInvoice(1000n, 'Order 42', 900, 'inv_1')
      expect(invoice.bolt11).toMatch(/^lnbc/)
      expect(invoice.paymentHash).toBe(HASH_HEX)
      expect(requests[0]!.headers[entry.header[0]]).toBe(entry.header[1])
      if (entry.name === 'LND REST') expect(JSON.parse(requests[0]!.body).value_msat).toBe('1000000')
      if (entry.name === 'LNbits') expect(JSON.parse(requests[0]!.body)).toMatchObject({ out: false, amount: 1000 })

      const scanner = new LightningScanner('mainnet', entry.config())
      const result = await scanner.scan({ targets: [target('BTC_LIGHTNING', { paymentHash: HASH_HEX })], cursor: {} })
      expect(result.transfers).toHaveLength(1)
      expect(result.transfers[0]).toMatchObject({ txid: HASH_HEX, amountAtomic: 1000n, detectedBy: 'node' })
      expect((await scanner.health()).ok).toBe(true)
    })
  }

  it('ignores unpaid invoices', async () => {
    handler = (_request, _body, response) => json(response, { paid: false })
    const scanner = new LightningScanner('mainnet', { implementation: 'lnbits', url: base, apiKey: 'k' })
    expect((await scanner.scan({ targets: [target('BTC_LIGHTNING', { paymentHash: HASH_HEX })], cursor: {} })).transfers).toHaveLength(0)
  })
})

describe('monero-wallet-rpc (view-only)', () => {
  const md5 = (value: string) => createHash('md5').update(value).digest('hex')
  const realm = 'monero-rpc'
  const nonce = 'abc123nonce'

  /** Digest-protected JSON-RPC (monero-wallet-rpc --rpc-login user:pass). */
  const rpc: Handler = (request, body, response) => {
    const auth = request.headers.authorization ?? ''
    if (!auth.startsWith('Digest ')) return response.writeHead(401, { 'www-authenticate': `Digest qop="auth",algorithm=MD5,realm="${realm}",nonce="${nonce}"` }).end()
    const field = (name: string) => auth.match(new RegExp(`${name}="?([^",]+)"?`))?.[1] ?? ''
    const ha1 = md5(`zpay:${realm}:secret`)
    const ha2 = md5(`POST:${field('uri')}`)
    const expected = md5(`${ha1}:${nonce}:${field('nc')}:${field('cnonce')}:auth:${ha2}`)
    if (field('response') !== expected) return response.writeHead(401).end()
    const { method, params } = JSON.parse(body)
    if (method === 'get_height') return json(response, { result: { height: 3_200_000 } })
    if (method === 'create_address') return json(response, { result: { address: '8subaddress', address_index: 7 } })
    if (method === 'get_transfers') {
      expect(params.subaddr_indices).toEqual([7])
      return json(response, {
        result: {
          in: [{ txid: 'tx_confirmed', amount: 1_500_000_000_000, confirmations: 12, height: 3_199_990, address: '8subaddress', subaddr_index: { major: 0, minor: 7 } }],
          pool: [
            { txid: 'tx_pool', amount: '250000000000', confirmations: 0, address: '8subaddress', subaddr_index: { major: 0, minor: 7 } },
            { txid: 'tx_double_spend', amount: 1, double_spend_seen: true, address: '8subaddress', subaddr_index: { major: 0, minor: 7 } },
            { txid: 'tx_other_invoice', amount: 1, address: '8other', subaddr_index: { major: 0, minor: 9 } },
          ],
        },
      })
    }
    json(response, { error: { message: `unknown method ${method}` } })
  }

  it('authenticates with HTTP Digest, creates subaddresses and detects confirmed + pool transfers', async () => {
    handler = rpc
    const scanner = new MoneroScanner('mainnet', { url: base, username: 'zpay', password: 'secret', accountIndex: 0 })
    expect(await scanner.createSubaddress('inv_1')).toEqual({ address: '8subaddress', index: 7 })
    const result = await scanner.scan({ targets: [target('XMR', { subaddressIndex: 7 })], cursor: {} })
    expect(result.tip).toBe(3_200_000n)
    expect(result.transfers.map(transfer => [transfer.txid, transfer.amountAtomic, transfer.confirmations])).toEqual([
      ['tx_confirmed', 1_500_000_000_000n, 12],
      ['tx_pool', 250_000_000_000n, 0],
    ])
    expect((await scanner.health()).ok).toBe(true)
  })

  it('reports a wrong password as unhealthy', async () => {
    handler = rpc
    const scanner = new MoneroScanner('mainnet', { url: base, username: 'zpay', password: 'wrong' })
    const health = await scanner.health()
    expect(health.ok).toBe(false)
    expect(health.error).toMatch(/HTTP 401/)
  })
})
