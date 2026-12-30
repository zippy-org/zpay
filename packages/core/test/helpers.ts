import { createBase58check } from '@scure/base'
import { sha256 } from '@noble/hashes/sha2.js'

export const base58check = createBase58check(sha256)

/** Legacy P2PKH address → its 20-byte hash (drops the version byte). */
export const base58checkVersionless = (address: string): Uint8Array => base58check.decode(address).slice(1)
