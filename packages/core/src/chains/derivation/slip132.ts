import { HDKey } from '@scure/bip32'
import { base58check } from './hash'

export type ScriptType = 'p2pkh' | 'p2sh-p2wpkh' | 'p2wpkh' | 'p2tr'

const XPUB = 0x0488b21e
const TPUB = 0x043587cf

/** Public extended-key version bytes (SLIP-0132) → implied script type and network. */
const VERSIONS: Record<number, { script: ScriptType | null; testnet: boolean; name: string }> = {
  0x0488b21e: { script: null, testnet: false, name: 'xpub' },
  0x049d7cb2: { script: 'p2sh-p2wpkh', testnet: false, name: 'ypub' },
  0x04b24746: { script: 'p2wpkh', testnet: false, name: 'zpub' },
  0x043587cf: { script: null, testnet: true, name: 'tpub' },
  0x044a5262: { script: 'p2sh-p2wpkh', testnet: true, name: 'upub' },
  0x045f1c76: { script: 'p2wpkh', testnet: true, name: 'vpub' },
  0x019da462: { script: 'p2pkh', testnet: false, name: 'Ltub' },
  0x01b26ef6: { script: 'p2sh-p2wpkh', testnet: false, name: 'Mtub' },
  0x0436f6e1: { script: 'p2pkh', testnet: true, name: 'ttub' },
  0x02facafd: { script: 'p2pkh', testnet: false, name: 'dgub' },
  0x0432a9a8: { script: 'p2pkh', testnet: true, name: 'tgub' },
  0x02fe52f8: { script: 'p2pkh', testnet: false, name: 'drkp' },
}

/** Private extended-key versions: refusing them protects merchants from pasting a spending key. */
const PRIVATE_VERSIONS = new Set([0x0488ade4, 0x049d7878, 0x04b2430c, 0x04358394, 0x044a4e28, 0x045f18bc, 0x019d9cfe, 0x01b26792, 0x02fac398])

export type ParsedExtendedKey = {
  hdkey: HDKey
  impliedScript: ScriptType | null
  testnet: boolean
  versionName: string
  depth: number
  fingerprint: string
  /** canonical xpub/tpub re-encoding */
  normalized: string
}

export class ExtendedKeyError extends Error {}

export const parseExtendedPublicKey = (input: string): ParsedExtendedKey => {
  const trimmed = input.trim()
  let payload: Uint8Array
  try {
    payload = base58check.decode(trimmed)
  } catch {
    throw new ExtendedKeyError('Not a valid extended public key (bad base58 checksum)')
  }
  if (payload.length !== 78) throw new ExtendedKeyError('Extended key must be 78 bytes')
  const version = new DataView(payload.buffer, payload.byteOffset).getUint32(0)
  if (PRIVATE_VERSIONS.has(version) || payload[45] === 0x00) {
    throw new ExtendedKeyError('This is a PRIVATE key. Never paste a private key: export the public key (xpub/zpub) instead.')
  }
  const known = VERSIONS[version]
  const testnet = known?.testnet ?? false
  const normalizedPayload = payload.slice()
  new DataView(normalizedPayload.buffer).setUint32(0, testnet ? TPUB : XPUB)
  const normalized = base58check.encode(normalizedPayload)
  const hdkey = HDKey.fromExtendedKey(normalized, testnet ? { private: 0x04358394, public: TPUB } : undefined)
  return {
    hdkey,
    impliedScript: known?.script ?? null,
    testnet,
    versionName: known?.name ?? `0x${version.toString(16)}`,
    depth: hdkey.depth,
    fingerprint: hdkey.fingerprint.toString(16).padStart(8, '0'),
    normalized,
  }
}

/**
 * Accepts a bare extended key or a single-key output descriptor
 * (`wpkh([fp/84'/0'/0']xpub…/0/*)`, `sh(wpkh(…))`, `pkh(…)`, `tr(…)`).
 */
export const parseKeyOrDescriptor = (input: string): { key: string; script: ScriptType | null; branch: number } => {
  const value = input.trim().replace(/#[a-z0-9]{8}$/, '')
  const patterns: Array<[RegExp, ScriptType]> = [
    [/^sh\(wpkh\((.+)\)\)$/, 'p2sh-p2wpkh'],
    [/^wpkh\((.+)\)$/, 'p2wpkh'],
    [/^pkh\((.+)\)$/, 'p2pkh'],
    [/^tr\((.+)\)$/, 'p2tr'],
  ]
  for (const [pattern, script] of patterns) {
    const match = value.match(pattern)
    if (!match) continue
    const inner = match[1]!.replace(/^\[[^\]]*\]/, '')
    const [key, ...path] = inner.split('/')
    const branch = path.length >= 1 && /^\d+$/.test(path[0]!) ? Number(path[0]) : 0
    return { key: key!, script, branch }
  }
  return { key: value, script: null, branch: 0 }
}
