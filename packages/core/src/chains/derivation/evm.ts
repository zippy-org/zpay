import { getAddress, isAddress } from 'viem'
import { parseExtendedPublicKey, parseKeyOrDescriptor } from './slip132'
import { ethereumAccountBytes, toHex } from './hash'

export const publicKeyToEvmAddress = (publicKey: Uint8Array): `0x${string}` =>
  getAddress(`0x${toHex(ethereumAccountBytes(publicKey))}`)

/** Account-level xpub (m/44'/60'/0') → …/0/index address. */
export const deriveEvmAddress = (xpub: string, index: number, branch = 0): `0x${string}` => {
  const parsed = parseExtendedPublicKey(parseKeyOrDescriptor(xpub).key)
  const child = parsed.hdkey.deriveChild(branch).deriveChild(index)
  if (!child.publicKey) throw new Error('Could not derive public key')
  return publicKeyToEvmAddress(child.publicKey)
}

export const isValidEvmAddress = (address: string): boolean => isAddress(address, { strict: false })
export const normalizeEvmAddress = (address: string): `0x${string}` => getAddress(address)
