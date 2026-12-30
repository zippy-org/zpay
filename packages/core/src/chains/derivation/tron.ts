import { base58check, concatBytes, ethereumAccountBytes, fromHex, toHex } from './hash'
import { parseExtendedPublicKey, parseKeyOrDescriptor } from './slip132'

const TRON_PREFIX = 0x41

export const publicKeyToTronAddress = (publicKey: Uint8Array): string =>
  base58check.encode(concatBytes(Uint8Array.of(TRON_PREFIX), ethereumAccountBytes(publicKey)))

export const deriveTronAddress = (xpub: string, index: number, branch = 0): string => {
  const parsed = parseExtendedPublicKey(parseKeyOrDescriptor(xpub).key)
  const child = parsed.hdkey.deriveChild(branch).deriveChild(index)
  if (!child.publicKey) throw new Error('Could not derive public key')
  return publicKeyToTronAddress(child.publicKey)
}

export const isValidTronAddress = (address: string): boolean => {
  try {
    const bytes = base58check.decode(address)
    return bytes.length === 21 && bytes[0] === TRON_PREFIX
  } catch {
    return false
  }
}

/** T… base58 → 41-prefixed hex (TronGrid uses both). */
export const tronToHex = (address: string): string => toHex(base58check.decode(address))
export const tronFromHex = (hex: string): string => {
  const clean = hex.replace(/^0x/, '')
  const bytes = fromHex(clean.length === 40 ? `41${clean}` : clean)
  return base58check.encode(bytes)
}
/** T… → 20-byte EVM-style hex (for ABI-encoded TRC-20 logs). */
export const tronToEvmHex = (address: string): `0x${string}` => `0x${tronToHex(address).slice(2)}`
