import { ASSETS, CHAINS, type AssetDef, type ChainDef, type Network, type NetworkDef } from './registry'

export * from './registry'

const chainById = new Map(CHAINS.map(chain => [chain.id, chain]))
const assetByCode = new Map(ASSETS.map(asset => [asset.code, asset]))

export const getChain = (id: string): ChainDef => {
  const chain = chainById.get(id)
  if (!chain) throw new Error(`Unknown chain: ${id}`)
  return chain
}

export const findChain = (id: string): ChainDef | undefined => chainById.get(id)

export const getNetwork = (chainId: string, network: Network): NetworkDef => getChain(chainId).networks[network]

export const networkFor = (livemode: boolean): Network => (livemode ? 'mainnet' : 'testnet')

/** Custom tokens registered by a store, injected at runtime. */
export type CustomTokenDef = {
  chain: string
  symbol: string
  name: string
  contract: string
  decimals: number
  livemode: boolean
}

export const customAssetCode = (token: Pick<CustomTokenDef, 'symbol' | 'chain' | 'contract'>): string =>
  `${token.symbol.toUpperCase()}_${token.chain.toUpperCase().replace(/-/g, '_')}_${token.contract.slice(-6).toUpperCase()}`

export const customTokenToAsset = (token: CustomTokenDef): AssetDef => ({
  code: customAssetCode(token),
  symbol: token.symbol.toUpperCase(),
  name: token.name,
  chain: token.chain,
  decimals: token.decimals,
  native: false,
  contract: { [token.livemode ? 'mainnet' : 'testnet']: token.contract },
  rateSymbol: token.symbol.toUpperCase(),
  peg: /^(USD|USDT|USDC|DAI|BUSD|TUSD|FDUSD|USDE|USDS|PYUSD)$/i.test(token.symbol) ? 'USD' : /^EUR/i.test(token.symbol) ? 'EUR' : undefined,
  color: '#64748b',
  rank: 60,
})

export const findAsset = (code: string, custom: AssetDef[] = []): AssetDef | undefined =>
  assetByCode.get(code) ?? custom.find(asset => asset.code === code)

export const getAsset = (code: string, custom: AssetDef[] = []): AssetDef => {
  const asset = findAsset(code, custom)
  if (!asset) throw new Error(`Unknown asset: ${code}`)
  return asset
}

/** Assets of a chain that exist on a given network (tokens need a contract on that network). */
export const assetsForChain = (chainId: string, network: Network, custom: AssetDef[] = []): AssetDef[] =>
  [...ASSETS, ...custom]
    .filter(asset => asset.chain === chainId)
    .filter(asset => asset.native || Boolean(asset.contract?.[network]))
    .sort((a, b) => a.rank - b.rank)

export const assetContract = (asset: AssetDef, network: Network): string | undefined => asset.contract?.[network]

export const explorerTxUrl = (chainId: string, network: Network, txid: string): string => {
  const template = findChain(chainId)?.networks[network].explorerTx
  return template ? template.replace('{txid}', txid) : ''
}

export const explorerAddressUrl = (chainId: string, network: Network, address: string): string => {
  const template = findChain(chainId)?.networks[network].explorerAddress
  return template ? template.replace('{address}', address) : ''
}

/** Human label "USDT · Tron" used in lists and the checkout. */
export const assetLabel = (asset: AssetDef): string => `${asset.symbol} · ${getChain(asset.chain).name}`

export const requiredConfirmations = (chainId: string, network: Network, override?: number | null): number =>
  override ?? getChain(chainId).defaultConfirmations[network]

export const allAssetCodes = (): string[] => ASSETS.map(asset => asset.code)
