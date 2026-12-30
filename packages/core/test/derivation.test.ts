import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'
import { describe, expect, it } from 'vitest'
import { getChain } from '../src/assets'
import {
  deriveAddress,
  encodeCashAddr,
  isValidAddress,
  parseExtendedPublicKey,
  previewAddresses,
} from '../src/chains/derivation'
import { base58check, base58checkVersionless } from './helpers'

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const root = HDKey.fromMasterSeed(mnemonicToSeedSync(MNEMONIC))
const accountXpub = (path: string) => root.derive(path).publicExtendedKey

/** Re-encode an xpub with SLIP-132 version bytes (what wallets actually export). */
const withVersion = (xpub: string, version: number) => {
  const payload = base58check.decode(xpub)
  const copy = payload.slice()
  new DataView(copy.buffer).setUint32(0, version)
  return base58check.encode(copy)
}

describe('watch-only derivation (BIP test vectors)', () => {
  it('BIP84 zpub → bc1q…', () => {
    const zpub = withVersion(accountXpub("m/84'/0'/0'"), 0x04b24746)
    expect(zpub).toBe('zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs')
    expect(previewAddresses('bitcoin', 'mainnet', { xpub: zpub }, 2)).toEqual([
      'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',
      'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g',
    ])
  })

  it('BIP49 ypub → 3…', () => {
    const ypub = withVersion(accountXpub("m/49'/0'/0'"), 0x049d7cb2)
    expect(deriveAddress('bitcoin', 'mainnet', { xpub: ypub }, 0)).toBe('37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf')
  })

  it('BIP44 xpub with p2pkh → 1…', () => {
    expect(deriveAddress('bitcoin', 'mainnet', { xpub: accountXpub("m/44'/0'/0'"), scriptType: 'p2pkh' }, 0)).toBe('1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA')
  })

  it('BIP86 taproot → bc1p…', () => {
    expect(deriveAddress('bitcoin', 'mainnet', { xpub: accountXpub("m/86'/0'/0'"), scriptType: 'p2tr' }, 0)).toBe('bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr')
  })

  it('output descriptors are accepted', () => {
    const xpub = accountXpub("m/84'/0'/0'")
    expect(deriveAddress('bitcoin', 'mainnet', { xpub: `wpkh([73c5da0a/84'/0'/0']${xpub}/0/*)` }, 0)).toBe('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu')
  })

  it('Ethereum m/44\'/60\'/0\'/0/0', () => {
    expect(deriveAddress('ethereum', 'mainnet', { xpub: accountXpub("m/44'/60'/0'") }, 0)).toBe('0x9858EfFD232B4033E47d90003D41EC34EcaEda94')
  })

  it('Tron m/44\'/195\'/0\'/0/0', () => {
    expect(deriveAddress('tron', 'mainnet', { xpub: accountXpub("m/44'/195'/0'") }, 0)).toBe('TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH')
  })

  it('Litecoin BIP84 → ltc1q…', () => {
    expect(deriveAddress('litecoin', 'mainnet', { xpub: accountXpub("m/84'/2'/0'") }, 0)).toBe('ltc1qjmxnz78nmc8nq77wuxh25n2es7rzm5c2rkk4wh')
  })

  it('Dogecoin BIP44 → D…', () => {
    expect(deriveAddress('dogecoin', 'mainnet', { xpub: accountXpub("m/44'/3'/0'") }, 0)).toBe('DBus3bamQjgJULBJtYXpEzDWQRwF5iwxgC')
  })

  it('testnet keys derive testnet addresses', () => {
    const vpub = withVersion(root.derive("m/84'/1'/0'").publicExtendedKey, 0x045f1c76)
    expect(deriveAddress('bitcoin', 'testnet', { xpub: vpub }, 0)).toBe('tb1q6rz28mcfaxtmd6v789l9rrlrusdprr9pqcpvkl')
  })

  it('refuses private keys', () => {
    expect(() => parseExtendedPublicKey(root.derive("m/84'/0'/0'").privateExtendedKey)).toThrow(/PRIVATE/)
  })
})

describe('CashAddr', () => {
  it('matches the spec example', () => {
    const hash = base58checkVersionless('1BpEi6DfDAUFd7GtittLSdBeYJvcoaVggu')
    expect(encodeCashAddr('bitcoincash', 0, hash)).toBe('bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a')
    expect(isValidAddress('bitcoin-cash', 'mainnet', 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a')).toBe(true)
  })
})

describe('address validation', () => {
  it.each([
    ['bitcoin', 'mainnet', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', true],
    ['bitcoin', 'mainnet', 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr', true],
    ['bitcoin', 'mainnet', '1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA', true],
    ['bitcoin', 'testnet', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', false],
    ['ethereum', 'mainnet', '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', true],
    ['ethereum', 'mainnet', '0x9858EfFD232B4033E47d90003D41EC34EcaEda9', false],
    ['tron', 'mainnet', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', true],
    ['tron', 'mainnet', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6x', false],
    ['solana', 'mainnet', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', true],
    ['xrp', 'mainnet', 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De', true],
    ['xrp', 'mainnet', 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5Dx', false],
    ['stellar', 'mainnet', 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', true],
    ['stellar', 'mainnet', 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPR5FV7Z4OBUL7', false],
    ['ton', 'mainnet', 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs', true],
    ['ton', 'mainnet', 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDt', false],
  ] as const)('%s %s %s → %s', (chain, network, address, expected) => {
    expect(isValidAddress(chain, network, address)).toBe(expected)
  })

  it('chain registry knows every family used in validation', () => {
    expect(getChain('monero').family).toBe('monero')
  })
})
