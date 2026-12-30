import { assetContract, getChain, type AssetDef, type Network } from '../assets'
import { fromAtomic } from '../lib/money'

const UTXO_SCHEMES: Record<string, string> = {
  bitcoin: 'bitcoin',
  litecoin: 'litecoin',
  dogecoin: 'dogecoin',
  'bitcoin-cash': 'bitcoincash',
  dash: 'dash',
  zcash: 'zcash',
}

export type UriInput = {
  asset: AssetDef
  network: Network
  address: string
  memo: string
  amountAtomic: bigint
  label?: string
  message?: string
}

const query = (params: Record<string, string | undefined>) => {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== '') as Array<[string, string]>
  return entries.length ? `?${entries.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')}` : ''
}

/** Wallet-openable payment URI for the QR code / "Open in wallet" button. */
export const buildPaymentUri = ({ asset, network, address, memo, amountAtomic, label, message }: UriInput): string => {
  const chain = getChain(asset.chain)
  const amount = fromAtomic(amountAtomic, asset.decimals)
  switch (chain.family) {
    case 'utxo': {
      const scheme = UTXO_SCHEMES[chain.id] ?? chain.id
      const bare = address.includes(':') ? address.split(':')[1]! : address
      return `${scheme}:${bare}${query({ amount, label, message })}`
    }
    case 'evm': {
      const chainId = chain.networks[network].evmChainId
      if (asset.native) return `ethereum:${address}@${chainId}${query({ value: amountAtomic.toString() })}`
      return `ethereum:${assetContract(asset, network)}@${chainId}/transfer${query({ address, uint256: amountAtomic.toString() })}`
    }
    case 'tron':
      return address
    case 'solana':
      return `solana:${address}${query({ amount, 'spl-token': asset.native ? undefined : assetContract(asset, network), reference: memo, label, message })}`
    case 'ton':
      return asset.native
        ? `ton://transfer/${address}${query({ amount: amountAtomic.toString(), text: memo })}`
        : `ton://transfer/${address}${query({ jetton: assetContract(asset, network), amount: amountAtomic.toString(), text: memo })}`
    case 'xrp':
      return `xrpl:${address}${query({ dt: memo, amount: asset.native ? amount : undefined })}`
    case 'stellar':
      return `web+stellar:pay${query({
        destination: address,
        amount,
        asset_code: asset.native ? undefined : asset.currencyCode,
        asset_issuer: asset.native ? undefined : assetContract(asset, network),
        memo,
        memo_type: memo ? 'MEMO_TEXT' : undefined,
      })}`
    case 'monero':
      return `monero:${address}${query({ tx_amount: amount, tx_description: message })}`
    case 'lightning':
      return `lightning:${address.toUpperCase()}`
  }
}
