import { base32nopad, base58, base58xmr, base58xrp, base64url, bech32, bech32m } from '@scure/base'
import { getChain, type Network } from '../../assets'
import { isValidCashAddr } from './cashaddr'
import { base58check, sha256 } from './hash'
import { isValidEvmAddress } from './evm'
import { isValidTronAddress } from './tron'

const crc16xmodem = (bytes: Uint8Array): number => {
  let crc = 0
  for (const byte of bytes) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc
}

const validUtxo = (chainId: string, network: Network, address: string): boolean => {
  const params = getChain(chainId).networks[network].utxo
  if (!params) return false
  if (params.cashaddrPrefix) {
    if (isValidCashAddr(address, params.cashaddrPrefix)) return true
  }
  if (params.bech32 && address.toLowerCase().startsWith(`${params.bech32}1`)) {
    try {
      const decoded = address.toLowerCase().includes(`${params.bech32}1p`) ? bech32m.decode(address as `${string}1${string}`) : bech32.decode(address as `${string}1${string}`)
      return decoded.prefix === params.bech32
    } catch {
      try {
        return bech32m.decode(address as `${string}1${string}`).prefix === params.bech32
      } catch {
        return false
      }
    }
  }
  try {
    const bytes = base58check.decode(address)
    const versions = [params.pubKeyHash, params.scriptHash]
    return versions.some(version => bytes.length === 20 + version.length && version.every((byte, index) => bytes[index] === byte))
  } catch {
    return false
  }
}

const validStellar = (address: string): boolean => {
  if (!/^G[A-Z2-7]{55}$/.test(address)) return false
  try {
    const bytes = base32nopad.decode(address)
    const payload = bytes.slice(0, -2)
    const checksum = bytes[bytes.length - 2]! | (bytes[bytes.length - 1]! << 8)
    return payload[0] === 6 << 3 && crc16xmodem(payload) === checksum
  } catch {
    return false
  }
}

const validTon = (address: string): boolean => {
  if (/^-?\d:[0-9a-fA-F]{64}$/.test(address)) return true
  if (!/^[A-Za-z0-9_\-+/]{48}$/.test(address)) return false
  try {
    const bytes = base64url.decode(address.replace(/\+/g, '-').replace(/\//g, '_'))
    if (bytes.length !== 36) return false
    const crc = crc16xmodem(bytes.slice(0, 34))
    return bytes[34] === crc >> 8 && bytes[35] === (crc & 0xff)
  } catch {
    return false
  }
}

const validXrp = (address: string): boolean => {
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(address)) return false
  try {
    const bytes = base58xrp.decode(address)
    const payload = bytes.slice(0, -4)
    const check = sha256(sha256(payload)).slice(0, 4)
    return payload.length === 21 && check.every((byte, index) => byte === bytes[bytes.length - 4 + index])
  } catch {
    return false
  }
}

const validMonero = (network: Network, address: string): boolean => {
  const prefixes = network === 'mainnet' ? /^[48]/ : /^[57]/
  if (!prefixes.test(address) || (address.length !== 95 && address.length !== 106)) return false
  try {
    base58xmr.decode(address)
    return true
  } catch {
    return false
  }
}

/** True when `address` can receive funds on `chainId`/`network`. Used for payouts & refund claims. */
export const isValidAddress = (chainId: string, network: Network, address: string): boolean => {
  const value = address.trim()
  if (!value) return false
  const family = getChain(chainId).family
  switch (family) {
    case 'utxo':
      return validUtxo(chainId, network, value)
    case 'evm':
      return isValidEvmAddress(value)
    case 'tron':
      return isValidTronAddress(value)
    case 'solana':
      try {
        return base58.decode(value).length === 32
      } catch {
        return false
      }
    case 'ton':
      return validTon(value)
    case 'xrp':
      return validXrp(value)
    case 'stellar':
      return validStellar(value)
    case 'monero':
      return validMonero(network, value)
    case 'lightning':
      return /^ln(bc|tb|bcrt)[0-9a-z]+$/i.test(value) || /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(value)
  }
}
