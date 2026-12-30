import { base58 } from '@scure/base'
import { getAddress } from 'viem'
import { describe, expect, it } from 'vitest'
import { ASSETS, CHAINS, assetsForChain, getAsset, getChain } from '../src/assets'
import { isValidTronAddress } from '../src/chains/derivation/tron'

describe('asset registry', () => {
  it('has unique asset codes and known chains', () => {
    const codes = ASSETS.map(asset => asset.code)
    expect(new Set(codes).size).toBe(codes.length)
    for (const asset of ASSETS) expect(() => getChain(asset.chain)).not.toThrow()
  })

  it('every chain native asset exists', () => {
    for (const chain of CHAINS) expect(getAsset(chain.nativeAsset).chain).toBe(chain.id)
  })

  it('EVM token contracts are valid EIP-55 checksummed addresses', () => {
    for (const asset of ASSETS.filter(a => getChain(a.chain).family === 'evm' && !a.native)) {
      for (const contract of Object.values(asset.contract ?? {})) {
        expect(getAddress(contract), `${asset.code} ${contract}`).toBe(contract)
      }
    }
  })

  it('Tron token contracts pass base58check', () => {
    for (const asset of ASSETS.filter(a => a.chain === 'tron' && !a.native)) {
      for (const contract of Object.values(asset.contract ?? {})) expect(isValidTronAddress(contract)).toBe(true)
    }
  })

  it('Solana mints decode to 32 bytes', () => {
    for (const asset of ASSETS.filter(a => a.chain === 'solana' && !a.native)) {
      for (const mint of Object.values(asset.contract ?? {})) expect(base58.decode(mint).length).toBe(32)
    }
  })

  it('covers 50+ assets across 20 chains', () => {
    expect(ASSETS.length).toBeGreaterThanOrEqual(50)
    expect(CHAINS.length).toBeGreaterThanOrEqual(20)
  })

  it('filters tokens without a contract on the network', () => {
    const testnet = assetsForChain('ethereum', 'testnet').map(a => a.code)
    expect(testnet).toContain('USDC_ETHEREUM')
    expect(testnet).not.toContain('USDT_ETHEREUM')
    expect(assetsForChain('ethereum', 'mainnet')[0]?.code).toBe('USDT_ETHEREUM')
  })
})
