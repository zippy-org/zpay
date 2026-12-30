/**
 * Demo Monero wallet: real keys and subaddresses derived from DEMO_MNEMONIC, plus a stand-in
 * for monero-wallet-rpc so the demo stores can take XMR without running a Monero node.
 *
 *   pnpm dev:monero        (mainnet on 127.0.0.1:18083, stagenet on 127.0.0.1:38083; also started by pnpm dev)
 *
 * The seed (seed-demo.ts) points every demo store's Monero wallets at this server, one
 * wallet-rpc account per store (accountIndex = store profile account). It answers the calls
 * ZPay makes: get_address, create_address, get_height and get_transfers (always empty: test
 * mode payments go through the simulator; a real XMR payment needs the real wallet-rpc).
 * Spend key = sc_reduce32(sha256(seed || "zpay-demo-monero")), view key = sc_reduce32(keccak(spend)),
 * so the addresses can be restored in any Monero wallet from those keys.
 */
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mnemonicToSeedSync } from '@scure/bip39'
import { base58xmr } from '@scure/base'
import { ed25519 } from '@noble/curves/ed25519.js'
import { keccak_256 } from '@noble/hashes/sha3.js'
import { sha256 } from '@noble/hashes/sha2.js'

export type MoneroNet = 'mainnet' | 'stagenet'
export type MoneroKeys = { spend: bigint; view: bigint; spendPub: Uint8Array; viewPub: Uint8Array }

const { Point } = ed25519
const L = Point.Fn.ORDER
// Network bytes: [primary, subaddress]. Mainnet addresses start with 4 / 8, stagenet with 5 / 7.
const PREFIX: Record<MoneroNet, [number, number]> = { mainnet: [18, 42], stagenet: [24, 36] }

const le = (bytes: Uint8Array) => bytes.reduceRight((acc, byte) => (acc << 8n) | BigInt(byte), 0n)
const toLe = (value: bigint) => Uint8Array.from({ length: 32 }, (_, i) => Number((value >> BigInt(8 * i)) & 0xffn))
const u32 = (value: number) => Uint8Array.from([value, value >> 8, value >> 16, value >> 24].map(byte => byte & 0xff))
const reduce = (bytes: Uint8Array) => le(bytes) % L
const concat = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap(part => [...part]))

export const moneroKeys = (seed: Uint8Array): MoneroKeys => {
  const spend = reduce(sha256(concat(seed, new TextEncoder().encode('zpay-demo-monero'))))
  const view = reduce(keccak_256(toLe(spend)))
  return { spend, view, spendPub: Point.BASE.multiply(spend).toBytes(), viewPub: Point.BASE.multiply(view).toBytes() }
}

const encode = (prefix: number, spendPub: Uint8Array, viewPub: Uint8Array) => {
  const body = concat(Uint8Array.of(prefix), spendPub, viewPub)
  return base58xmr.encode(concat(body, keccak_256(body).slice(0, 4)))
}

/** Address of subaddress (major, minor); (0, 0) is the wallet's primary address. */
export const moneroAddress = (keys: MoneroKeys, net: MoneroNet, major: number, minor: number) => {
  if (major === 0 && minor === 0) return encode(PREFIX[net][0], keys.spendPub, keys.viewPub)
  const m = reduce(keccak_256(concat(new TextEncoder().encode('SubAddr\0'), toLe(keys.view), u32(major), u32(minor))))
  const D = Point.fromBytes(keys.spendPub).add(Point.BASE.multiply(m))
  return encode(PREFIX[net][1], D.toBytes(), D.multiply(keys.view).toBytes())
}

/** Live-mode wallets use the mainnet port, test-mode wallets the stagenet one (like two real wallet-rpc). */
export const DEMO_MONERO_RPC_URL: Record<MoneroNet, string> = { mainnet: 'http://127.0.0.1:18083/json_rpc', stagenet: 'http://127.0.0.1:38083/json_rpc' }

// ───────────── stand-in monero-wallet-rpc ─────────────
const serve = () => {
  const file = join(import.meta.dirname, '..', '..', '..', '.dev-credentials.local')
  const mnemonic = existsSync(file) ? readFileSync(file, 'utf8').match(/^DEMO_MNEMONIC=(.+)$/m)?.[1]?.trim() : undefined
  if (!mnemonic) {
    // Started by pnpm dev: stay quiet instead of failing the other dev processes.
    console.log('demo-monero: no DEMO_MNEMONIC in .dev-credentials.local (run pnpm db:seed:demo), not starting')
    return
  }
  const keys = moneroKeys(mnemonicToSeedSync(mnemonic))
  for (const net of ['mainnet', 'stagenet'] as const) listen(keys, net)
}

const listen = (keys: MoneroKeys, net: MoneroNet) => {
  // Minor indices keep growing across restarts (the seed's history uses the low ones).
  let lastMinor = Math.floor(Date.now() / 1000) - 1_700_000_000
  const height = () => 3_200_000 + Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 120_000)

  const methods: Record<string, (params: Record<string, unknown>) => unknown> = {
    get_address: params => {
      const major = Number(params.account_index ?? 0)
      const address = moneroAddress(keys, net, major, 0)
      return { address, addresses: [{ address, address_index: 0, label: 'Primary', used: true }] }
    },
    create_address: params => {
      const minor = ++lastMinor
      return { address: moneroAddress(keys, net, Number(params.account_index ?? 0), minor), address_index: minor }
    },
    get_height: () => ({ height: height() }),
    get_transfers: () => ({}),
  }

  const port = Number(new URL(DEMO_MONERO_RPC_URL[net]).port)
  createServer((req, res) => {
    let body = ''
    req.on('data', chunk => (body += chunk))
    req.on('end', () => {
      let id: unknown = '0'
      let reply: object
      try {
        const call = JSON.parse(body) as { id?: unknown; method: string; params?: Record<string, unknown> }
        id = call.id ?? '0'
        const handler = methods[call.method]
        reply = handler ? { result: handler(call.params ?? {}) } : { error: { code: -32601, message: `Method not found: ${call.method}` } }
      } catch (error) {
        reply = { error: { code: -32700, message: (error as Error).message } }
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id, ...reply }))
    })
  })
    .on('error', error => console.log(`demo-monero: ${net} port ${port} unavailable (${(error as NodeJS.ErrnoException).code}), skipping`))
    .listen(port, '127.0.0.1', () => console.log(`demo-monero: wallet-rpc stand-in on ${DEMO_MONERO_RPC_URL[net]} (${net}, primary ${moneroAddress(keys, net, 0, 0)})`))
}

if (process.argv[1] && import.meta.filename === process.argv[1]) serve()
