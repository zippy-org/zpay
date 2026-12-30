import { p2pkh as scureP2pkh, p2sh, p2tr, p2wpkh } from '@scure/btc-signer'
import type { ChainDef, Network, UtxoParams } from '../../assets/registry'
import { encodeCashAddr } from './cashaddr'
import { base58check, concatBytes, hash160 } from './hash'
import { ExtendedKeyError, parseExtendedPublicKey, parseKeyOrDescriptor, type ScriptType } from './slip132'

export type UtxoWalletConfig = {
  xpub: string
  scriptType?: ScriptType
  /** 0 = receive branch (default), 1 = change */
  branch?: number
}

const scureNetwork = (params: UtxoParams) => ({
  bech32: params.bech32 ?? 'bc',
  pubKeyHash: params.pubKeyHash[0]!,
  scriptHash: params.scriptHash[0]!,
  wif: params.wif,
})

const encodeBase58 = (version: number[], hash: Uint8Array) => base58check.encode(concatBytes(Uint8Array.from(version), hash))

export const supportedScriptTypes = (chain: ChainDef): ScriptType[] => {
  const params = chain.networks.mainnet.utxo
  return params?.bech32 ? (chain.id === 'bitcoin' ? ['p2wpkh', 'p2tr', 'p2sh-p2wpkh', 'p2pkh'] : ['p2wpkh', 'p2sh-p2wpkh', 'p2pkh']) : ['p2pkh']
}

/** Resolves the effective script type of a UTXO wallet config. */
export const resolveScriptType = (chain: ChainDef, config: UtxoWalletConfig): ScriptType => {
  const descriptor = parseKeyOrDescriptor(config.xpub)
  const parsed = parseExtendedPublicKey(descriptor.key)
  const script = config.scriptType ?? descriptor.script ?? parsed.impliedScript ?? (chain.networks.mainnet.utxo?.bech32 ? 'p2wpkh' : 'p2pkh')
  if (!supportedScriptTypes(chain).includes(script)) {
    throw new ExtendedKeyError(`${chain.name} does not support ${script} addresses`)
  }
  return script
}

export const deriveUtxoAddress = (chain: ChainDef, network: Network, config: UtxoWalletConfig, index: number): string => {
  const params = chain.networks[network].utxo
  if (!params) throw new Error(`${chain.id} is not a UTXO chain`)
  const descriptor = parseKeyOrDescriptor(config.xpub)
  const parsed = parseExtendedPublicKey(descriptor.key)
  const branch = config.branch ?? descriptor.branch ?? 0
  const child = parsed.hdkey.deriveChild(branch).deriveChild(index)
  const publicKey = child.publicKey
  if (!publicKey) throw new Error('Could not derive public key')
  const script = resolveScriptType(chain, config)

  switch (script) {
    case 'p2pkh': {
      const hash = hash160(publicKey)
      if (params.cashaddrPrefix) return encodeCashAddr(params.cashaddrPrefix, 0, hash)
      if (params.pubKeyHash.length === 1) return scureP2pkh(publicKey, scureNetwork(params)).address!
      return encodeBase58(params.pubKeyHash, hash)
    }
    case 'p2wpkh':
      return p2wpkh(publicKey, scureNetwork(params)).address!
    case 'p2sh-p2wpkh':
      return p2sh(p2wpkh(publicKey, scureNetwork(params)), scureNetwork(params)).address!
    case 'p2tr':
      return p2tr(publicKey.slice(1), undefined, scureNetwork(params)).address!
  }
}
