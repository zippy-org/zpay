import { createBase58check } from '@scure/base'
import { ripemd160 } from '@noble/hashes/legacy.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { keccak_256 } from '@noble/hashes/sha3.js'
import { secp256k1 } from '@noble/curves/secp256k1.js'

export { keccak_256, sha256 }

export const base58check = createBase58check(sha256)

export const hash160 = (bytes: Uint8Array): Uint8Array => ripemd160(sha256(bytes))

export const concatBytes = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export const toHex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex')
export const fromHex = (hex: string): Uint8Array => Uint8Array.from(Buffer.from(hex.replace(/^0x/, ''), 'hex'))

/** Compressed (33 bytes) → uncompressed (65 bytes) secp256k1 public key. */
export const decompressPublicKey = (publicKey: Uint8Array): Uint8Array =>
  secp256k1.Point.fromBytes(publicKey).toBytes(false)

/** keccak256(uncompressed[1:])[12:] — the 20-byte account id shared by EVM and Tron. */
export const ethereumAccountBytes = (publicKey: Uint8Array): Uint8Array => {
  const uncompressed = publicKey.length === 65 ? publicKey : decompressPublicKey(publicKey)
  return keccak_256(uncompressed.slice(1)).slice(12)
}
