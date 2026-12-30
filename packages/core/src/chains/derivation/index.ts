import { getChain, type Network } from '../../assets'
import { deriveEvmAddress } from './evm'
import { deriveTronAddress } from './tron'
import { deriveUtxoAddress, type UtxoWalletConfig } from './utxo'

export * from './cashaddr'
export * from './evm'
export * from './slip132'
export * from './tron'
export * from './utxo'
export * from './validate'

export type XpubConfig = UtxoWalletConfig

/** Watch-only address derivation for any xpub-capable chain. */
export const deriveAddress = (chainId: string, network: Network, config: XpubConfig, index: number): string => {
  const chain = getChain(chainId)
  switch (chain.family) {
    case 'utxo':
      return deriveUtxoAddress(chain, network, config, index)
    case 'evm':
      return deriveEvmAddress(config.xpub, index, config.branch ?? 0)
    case 'tron':
      return deriveTronAddress(config.xpub, index, config.branch ?? 0)
    default:
      throw new Error(`${chain.name} does not support xpub derivation`)
  }
}

export const previewAddresses = (chainId: string, network: Network, config: XpubConfig, count = 5): string[] =>
  Array.from({ length: count }, (_, index) => deriveAddress(chainId, network, config, index))
