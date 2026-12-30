import { getChain, requiredConfirmations, type Network, type UtxoBackend } from '../assets'
import { env } from '../lib/env'
import { BitcoindScanner, BlockbookScanner, EsploraScanner } from './adapters/utxo'
import { EvmScanner } from './adapters/evm'
import { SolanaScanner } from './adapters/solana'
import { StellarScanner } from './adapters/stellar'
import { TonScanner } from './adapters/ton'
import { TronScanner } from './adapters/tron'
import { XrpScanner } from './adapters/xrp'
import type { ChainScanner } from './types'

/** Per-chain endpoint configured by the server admin (ServerSetting `rpc`). */
export type EndpointConfig = { url: string; backend?: UtxoBackend; apiKey?: string }
export type EndpointOverrides = Record<string, EndpointConfig | undefined>

export const endpointKey = (chain: string, network: Network) => `${chain}:${network}`

export const resolveEndpoint = (chain: string, network: Network, overrides: EndpointOverrides = {}): EndpointConfig | null => {
  const fromEnv = env.rpcOverride(chain, network)
  if (fromEnv) return { url: fromEnv }
  const configured = overrides[endpointKey(chain, network)]
  if (configured?.url) return configured
  const def = getChain(chain).networks[network]
  const url = def.endpoints[0]
  return url ? { url, backend: def.utxoBackend } : null
}

const detectUtxoBackend = (endpoint: EndpointConfig, fallback?: UtxoBackend): UtxoBackend => {
  if (endpoint.backend) return endpoint.backend
  if (/\/wallet\//.test(endpoint.url) || /^https?:\/\/[^/]*:[^/]*@/.test(endpoint.url)) return 'bitcoind'
  if (/trezor|blockbook/i.test(endpoint.url)) return 'blockbook'
  return fallback ?? 'esplora'
}

const cache = new Map<string, ChainScanner>()

/** Scanner for a shared (non node-based) chain. Lightning & Monero are per wallet. */
export const getScanner = (chain: string, network: Network, overrides: EndpointOverrides = {}): ChainScanner | null => {
  const def = getChain(chain)
  const endpoint = resolveEndpoint(chain, network, overrides)
  if (!endpoint) return null
  const key = `${chain}:${network}:${endpoint.url}:${endpoint.backend ?? ''}`
  const cached = cache.get(key)
  if (cached) return cached
  let scanner: ChainScanner | null = null
  switch (def.family) {
    case 'utxo': {
      const backend = detectUtxoBackend(endpoint, def.networks[network].utxoBackend)
      scanner =
        backend === 'bitcoind'
          ? new BitcoindScanner(chain, network, endpoint.url)
          : backend === 'blockbook'
            ? new BlockbookScanner(chain, network, endpoint.url)
            : new EsploraScanner(chain, network, endpoint.url)
      break
    }
    case 'evm':
      scanner = new EvmScanner(chain, network, endpoint.url)
      break
    case 'tron':
      scanner = new TronScanner(chain, network, endpoint.url, requiredConfirmations(chain, network))
      break
    case 'solana':
      scanner = new SolanaScanner(chain, network, endpoint.url)
      break
    case 'ton':
      scanner = new TonScanner(chain, network, endpoint.url, endpoint.apiKey)
      break
    case 'xrp':
      scanner = new XrpScanner(chain, network, endpoint.url)
      break
    case 'stellar':
      scanner = new StellarScanner(chain, network, endpoint.url)
      break
    default:
      scanner = null
  }
  if (scanner) cache.set(key, scanner)
  return scanner
}

export const clearScannerCache = () => cache.clear()
