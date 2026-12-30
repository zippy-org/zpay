/**
 * Chain & asset registry. Contract addresses verified on 2026-10-17 against the
 * issuers' official lists (Tether, Circle, PayPal, Ripple, MakerDAO). EVM
 * addresses are EIP-55 checksummed — `assets.test.ts` fails on any typo.
 */

export type Network = 'mainnet' | 'testnet'
export const NETWORKS: Network[] = ['mainnet', 'testnet']

export type ChainFamily = 'utxo' | 'evm' | 'tron' | 'solana' | 'ton' | 'xrp' | 'stellar' | 'monero' | 'lightning'
export type WalletKind = 'xpub' | 'smartsweep' | 'memo' | 'lightning' | 'monero'
export type UtxoBackend = 'esplora' | 'blockbook' | 'bitcoind'

export type UtxoParams = {
  bech32?: string
  /** base58 version byte(s) for P2PKH */
  pubKeyHash: number[]
  /** base58 version byte(s) for P2SH */
  scriptHash: number[]
  cashaddrPrefix?: string
  wif: number
}

export type NetworkDef = {
  label: string
  /** default public endpoints — override with RPC_<CHAIN>_<NETWORK> or in server settings */
  endpoints: string[]
  utxoBackend?: UtxoBackend
  evmChainId?: number
  explorerTx: string
  explorerAddress: string
  utxo?: UtxoParams
}

export type ChainDef = {
  id: string
  name: string
  family: ChainFamily
  nativeAsset: string
  /** BIP44 coin type used for xpub derivation */
  coinType: number
  walletKinds: WalletKind[]
  defaultConfirmations: Record<Network, number>
  blockTimeSec: number
  color: string
  networks: Record<Network, NetworkDef>
}

export type AssetDef = {
  code: string
  symbol: string
  name: string
  chain: string
  decimals: number
  native: boolean
  /** token contract / mint / jetton master / issuer per network */
  contract?: Partial<Record<Network, string>>
  /** XRP issued currency code (hex, 40 chars) or Stellar asset code */
  currencyCode?: string
  /** symbol used to look up exchange rates */
  rateSymbol: string
  /** fiat peg used as a rate fallback */
  peg?: 'USD' | 'EUR'
  color: string
  /** display priority in the checkout (lower first) */
  rank: number
}

const evm = (
  id: string,
  name: string,
  nativeAsset: string,
  mainnetChainId: number,
  testnetChainId: number,
  testnetLabel: string,
  explorer: string,
  testExplorer: string,
  publicnode: string,
  testPublicnode: string,
  confirmations: number,
  blockTimeSec: number,
  color: string,
): ChainDef => ({
  id,
  name,
  family: 'evm',
  nativeAsset,
  coinType: 60,
  walletKinds: ['smartsweep', 'xpub'],
  defaultConfirmations: { mainnet: confirmations, testnet: 1 },
  blockTimeSec,
  color,
  networks: {
    mainnet: {
      label: name,
      evmChainId: mainnetChainId,
      endpoints: [`https://${publicnode}-rpc.publicnode.com`],
      explorerTx: `${explorer}/tx/{txid}`,
      explorerAddress: `${explorer}/address/{address}`,
    },
    testnet: {
      label: testnetLabel,
      evmChainId: testnetChainId,
      endpoints: [`https://${testPublicnode}-rpc.publicnode.com`],
      explorerTx: `${testExplorer}/tx/{txid}`,
      explorerAddress: `${testExplorer}/address/{address}`,
    },
  },
})

export const CHAINS: ChainDef[] = [
  {
    id: 'bitcoin',
    name: 'Bitcoin',
    family: 'utxo',
    nativeAsset: 'BTC',
    coinType: 0,
    walletKinds: ['xpub'],
    defaultConfirmations: { mainnet: 1, testnet: 1 },
    blockTimeSec: 600,
    color: '#f7931a',
    networks: {
      mainnet: {
        label: 'Bitcoin',
        endpoints: ['https://mempool.space/api'],
        utxoBackend: 'esplora',
        explorerTx: 'https://mempool.space/tx/{txid}',
        explorerAddress: 'https://mempool.space/address/{address}',
        utxo: { bech32: 'bc', pubKeyHash: [0x00], scriptHash: [0x05], wif: 0x80 },
      },
      testnet: {
        label: 'Bitcoin Testnet4',
        endpoints: ['https://mempool.space/testnet4/api'],
        utxoBackend: 'esplora',
        explorerTx: 'https://mempool.space/testnet4/tx/{txid}',
        explorerAddress: 'https://mempool.space/testnet4/address/{address}',
        utxo: { bech32: 'tb', pubKeyHash: [0x6f], scriptHash: [0xc4], wif: 0xef },
      },
    },
  },
  {
    id: 'litecoin',
    name: 'Litecoin',
    family: 'utxo',
    nativeAsset: 'LTC',
    coinType: 2,
    walletKinds: ['xpub'],
    defaultConfirmations: { mainnet: 2, testnet: 1 },
    blockTimeSec: 150,
    color: '#345d9d',
    networks: {
      mainnet: {
        label: 'Litecoin',
        endpoints: ['https://litecoinspace.org/api'],
        utxoBackend: 'esplora',
        explorerTx: 'https://litecoinspace.org/tx/{txid}',
        explorerAddress: 'https://litecoinspace.org/address/{address}',
        utxo: { bech32: 'ltc', pubKeyHash: [0x30], scriptHash: [0x32], wif: 0xb0 },
      },
      testnet: {
        label: 'Litecoin Testnet',
        endpoints: ['https://litecoinspace.org/testnet/api'],
        utxoBackend: 'esplora',
        explorerTx: 'https://litecoinspace.org/testnet/tx/{txid}',
        explorerAddress: 'https://litecoinspace.org/testnet/address/{address}',
        utxo: { bech32: 'tltc', pubKeyHash: [0x6f], scriptHash: [0x3a], wif: 0xef },
      },
    },
  },
  {
    id: 'dogecoin',
    name: 'Dogecoin',
    family: 'utxo',
    nativeAsset: 'DOGE',
    coinType: 3,
    walletKinds: ['xpub'],
    defaultConfirmations: { mainnet: 6, testnet: 1 },
    blockTimeSec: 60,
    color: '#c2a633',
    networks: {
      mainnet: {
        label: 'Dogecoin',
        endpoints: ['https://doge1.trezor.io'],
        utxoBackend: 'blockbook',
        explorerTx: 'https://blockchair.com/dogecoin/transaction/{txid}',
        explorerAddress: 'https://blockchair.com/dogecoin/address/{address}',
        utxo: { pubKeyHash: [0x1e], scriptHash: [0x16], wif: 0x9e },
      },
      testnet: {
        label: 'Dogecoin Testnet',
        endpoints: [],
        utxoBackend: 'blockbook',
        explorerTx: 'https://sochain.com/tx/DOGETEST/{txid}',
        explorerAddress: 'https://sochain.com/address/DOGETEST/{address}',
        utxo: { pubKeyHash: [0x71], scriptHash: [0xc4], wif: 0xf1 },
      },
    },
  },
  {
    id: 'bitcoin-cash',
    name: 'Bitcoin Cash',
    family: 'utxo',
    nativeAsset: 'BCH',
    coinType: 145,
    walletKinds: ['xpub'],
    defaultConfirmations: { mainnet: 2, testnet: 1 },
    blockTimeSec: 600,
    color: '#0ac18e',
    networks: {
      mainnet: {
        label: 'Bitcoin Cash',
        endpoints: ['https://bch1.trezor.io'],
        utxoBackend: 'blockbook',
        explorerTx: 'https://blockchair.com/bitcoin-cash/transaction/{txid}',
        explorerAddress: 'https://blockchair.com/bitcoin-cash/address/{address}',
        utxo: { pubKeyHash: [0x00], scriptHash: [0x05], cashaddrPrefix: 'bitcoincash', wif: 0x80 },
      },
      testnet: {
        label: 'Bitcoin Cash Testnet',
        endpoints: [],
        utxoBackend: 'blockbook',
        explorerTx: 'https://tbch.loping.net/tx/{txid}',
        explorerAddress: 'https://tbch.loping.net/address/{address}',
        utxo: { pubKeyHash: [0x6f], scriptHash: [0xc4], cashaddrPrefix: 'bchtest', wif: 0xef },
      },
    },
  },
  {
    id: 'dash',
    name: 'Dash',
    family: 'utxo',
    nativeAsset: 'DASH',
    coinType: 5,
    walletKinds: ['xpub'],
    defaultConfirmations: { mainnet: 2, testnet: 1 },
    blockTimeSec: 150,
    color: '#008ce7',
    networks: {
      mainnet: {
        label: 'Dash',
        endpoints: ['https://dash1.trezor.io'],
        utxoBackend: 'blockbook',
        explorerTx: 'https://blockchair.com/dash/transaction/{txid}',
        explorerAddress: 'https://blockchair.com/dash/address/{address}',
        utxo: { pubKeyHash: [0x4c], scriptHash: [0x10], wif: 0xcc },
      },
      testnet: {
        label: 'Dash Testnet',
        endpoints: [],
        utxoBackend: 'blockbook',
        explorerTx: 'https://blockexplorer.one/dash/testnet/tx/{txid}',
        explorerAddress: 'https://blockexplorer.one/dash/testnet/address/{address}',
        utxo: { pubKeyHash: [0x8c], scriptHash: [0x13], wif: 0xef },
      },
    },
  },
  {
    id: 'zcash',
    name: 'Zcash (transparent)',
    family: 'utxo',
    nativeAsset: 'ZEC',
    coinType: 133,
    walletKinds: ['xpub'],
    defaultConfirmations: { mainnet: 6, testnet: 1 },
    blockTimeSec: 75,
    color: '#f4b728',
    networks: {
      mainnet: {
        label: 'Zcash',
        endpoints: ['https://zec1.trezor.io'],
        utxoBackend: 'blockbook',
        explorerTx: 'https://blockchair.com/zcash/transaction/{txid}',
        explorerAddress: 'https://blockchair.com/zcash/address/{address}',
        utxo: { pubKeyHash: [0x1c, 0xb8], scriptHash: [0x1c, 0xbd], wif: 0x80 },
      },
      testnet: {
        label: 'Zcash Testnet',
        endpoints: [],
        utxoBackend: 'blockbook',
        explorerTx: 'https://blockexplorer.one/zcash/testnet/tx/{txid}',
        explorerAddress: 'https://blockexplorer.one/zcash/testnet/address/{address}',
        utxo: { pubKeyHash: [0x1d, 0x25], scriptHash: [0x1c, 0xba], wif: 0xef },
      },
    },
  },
  evm('ethereum', 'Ethereum', 'ETH', 1, 11155111, 'Ethereum Sepolia', 'https://etherscan.io', 'https://sepolia.etherscan.io', 'ethereum', 'ethereum-sepolia', 12, 12, '#627eea'),
  evm('bsc', 'BNB Smart Chain', 'BNB', 56, 97, 'BSC Testnet', 'https://bscscan.com', 'https://testnet.bscscan.com', 'bsc', 'bsc-testnet', 15, 3, '#f0b90b'),
  evm('polygon', 'Polygon', 'POL', 137, 80002, 'Polygon Amoy', 'https://polygonscan.com', 'https://amoy.polygonscan.com', 'polygon-bor', 'polygon-amoy-bor', 64, 2, '#8247e5'),
  evm('arbitrum', 'Arbitrum One', 'ETH_ARBITRUM', 42161, 421614, 'Arbitrum Sepolia', 'https://arbiscan.io', 'https://sepolia.arbiscan.io', 'arbitrum-one', 'arbitrum-sepolia', 20, 0.25, '#28a0f0'),
  evm('optimism', 'OP Mainnet', 'ETH_OPTIMISM', 10, 11155420, 'OP Sepolia', 'https://optimistic.etherscan.io', 'https://sepolia-optimism.etherscan.io', 'optimism', 'optimism-sepolia', 20, 2, '#ff0420'),
  evm('base', 'Base', 'ETH_BASE', 8453, 84532, 'Base Sepolia', 'https://basescan.org', 'https://sepolia.basescan.org', 'base', 'base-sepolia', 20, 2, '#0052ff'),
  evm('avalanche', 'Avalanche C-Chain', 'AVAX', 43114, 43113, 'Avalanche Fuji', 'https://snowtrace.io', 'https://testnet.snowtrace.io', 'avalanche-c-chain', 'avalanche-fuji-c-chain', 6, 2, '#e84142'),
  evm('linea', 'Linea', 'ETH_LINEA', 59144, 59141, 'Linea Sepolia', 'https://lineascan.build', 'https://sepolia.lineascan.build', 'linea', 'linea-sepolia', 20, 2, '#121212'),
  {
    id: 'tron',
    name: 'Tron',
    family: 'tron',
    nativeAsset: 'TRX',
    coinType: 195,
    walletKinds: ['xpub'],
    defaultConfirmations: { mainnet: 19, testnet: 1 },
    blockTimeSec: 3,
    color: '#ff060a',
    networks: {
      mainnet: {
        label: 'Tron',
        endpoints: ['https://api.trongrid.io'],
        explorerTx: 'https://tronscan.org/#/transaction/{txid}',
        explorerAddress: 'https://tronscan.org/#/address/{address}',
      },
      testnet: {
        label: 'Tron Nile',
        endpoints: ['https://nile.trongrid.io'],
        explorerTx: 'https://nile.tronscan.org/#/transaction/{txid}',
        explorerAddress: 'https://nile.tronscan.org/#/address/{address}',
      },
    },
  },
  {
    id: 'solana',
    name: 'Solana',
    family: 'solana',
    nativeAsset: 'SOL',
    coinType: 501,
    walletKinds: ['memo'],
    defaultConfirmations: { mainnet: 1, testnet: 1 },
    blockTimeSec: 0.4,
    color: '#9945ff',
    networks: {
      mainnet: {
        label: 'Solana',
        // api.mainnet-beta throttles history scans hard; PublicNode is the more permissive public default
        endpoints: ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'],
        explorerTx: 'https://solscan.io/tx/{txid}',
        explorerAddress: 'https://solscan.io/account/{address}',
      },
      testnet: {
        label: 'Solana Devnet',
        endpoints: ['https://api.devnet.solana.com'],
        explorerTx: 'https://solscan.io/tx/{txid}?cluster=devnet',
        explorerAddress: 'https://solscan.io/account/{address}?cluster=devnet',
      },
    },
  },
  {
    id: 'ton',
    name: 'TON',
    family: 'ton',
    nativeAsset: 'TON',
    coinType: 607,
    walletKinds: ['memo'],
    defaultConfirmations: { mainnet: 1, testnet: 1 },
    blockTimeSec: 5,
    color: '#0098ea',
    networks: {
      mainnet: {
        label: 'TON',
        endpoints: ['https://toncenter.com/api/v3'],
        explorerTx: 'https://tonviewer.com/transaction/{txid}',
        explorerAddress: 'https://tonviewer.com/{address}',
      },
      testnet: {
        label: 'TON Testnet',
        endpoints: ['https://testnet.toncenter.com/api/v3'],
        explorerTx: 'https://testnet.tonviewer.com/transaction/{txid}',
        explorerAddress: 'https://testnet.tonviewer.com/{address}',
      },
    },
  },
  {
    id: 'xrp',
    name: 'XRP Ledger',
    family: 'xrp',
    nativeAsset: 'XRP',
    coinType: 144,
    walletKinds: ['memo'],
    defaultConfirmations: { mainnet: 1, testnet: 1 },
    blockTimeSec: 4,
    color: '#23292f',
    networks: {
      mainnet: {
        label: 'XRP Ledger',
        endpoints: ['https://xrplcluster.com'],
        explorerTx: 'https://livenet.xrpl.org/transactions/{txid}',
        explorerAddress: 'https://livenet.xrpl.org/accounts/{address}',
      },
      testnet: {
        label: 'XRPL Testnet',
        endpoints: ['https://s.altnet.rippletest.net:51234'],
        explorerTx: 'https://testnet.xrpl.org/transactions/{txid}',
        explorerAddress: 'https://testnet.xrpl.org/accounts/{address}',
      },
    },
  },
  {
    id: 'stellar',
    name: 'Stellar',
    family: 'stellar',
    nativeAsset: 'XLM',
    coinType: 148,
    walletKinds: ['memo'],
    defaultConfirmations: { mainnet: 1, testnet: 1 },
    blockTimeSec: 5,
    color: '#0f0f0f',
    networks: {
      mainnet: {
        label: 'Stellar',
        endpoints: ['https://horizon.stellar.org'],
        explorerTx: 'https://stellar.expert/explorer/public/tx/{txid}',
        explorerAddress: 'https://stellar.expert/explorer/public/account/{address}',
      },
      testnet: {
        label: 'Stellar Testnet',
        endpoints: ['https://horizon-testnet.stellar.org'],
        explorerTx: 'https://stellar.expert/explorer/testnet/tx/{txid}',
        explorerAddress: 'https://stellar.expert/explorer/testnet/account/{address}',
      },
    },
  },
  {
    id: 'monero',
    name: 'Monero',
    family: 'monero',
    nativeAsset: 'XMR',
    coinType: 128,
    walletKinds: ['monero'],
    defaultConfirmations: { mainnet: 10, testnet: 1 },
    blockTimeSec: 120,
    color: '#ff6600',
    networks: {
      mainnet: {
        label: 'Monero',
        endpoints: [],
        explorerTx: 'https://xmrchain.net/tx/{txid}',
        explorerAddress: 'https://xmrchain.net/search?value={address}',
      },
      testnet: {
        label: 'Monero Stagenet',
        endpoints: [],
        explorerTx: 'https://stagenet.xmrchain.net/tx/{txid}',
        explorerAddress: 'https://stagenet.xmrchain.net/search?value={address}',
      },
    },
  },
  {
    id: 'lightning',
    name: 'Lightning Network',
    family: 'lightning',
    nativeAsset: 'BTC_LIGHTNING',
    coinType: 0,
    walletKinds: ['lightning'],
    defaultConfirmations: { mainnet: 0, testnet: 0 },
    blockTimeSec: 1,
    color: '#792ee5',
    networks: {
      mainnet: { label: 'Lightning', endpoints: [], explorerTx: '', explorerAddress: '' },
      testnet: { label: 'Lightning (testnet)', endpoints: [], explorerTx: '', explorerAddress: '' },
    },
  },
]

const token = (
  symbol: string,
  name: string,
  chain: string,
  decimals: number,
  contract: Partial<Record<Network, string>>,
  extra: Partial<AssetDef> = {},
): AssetDef => ({
  code: `${symbol}_${chain.toUpperCase().replace(/-/g, '_')}`,
  symbol,
  name,
  chain,
  decimals,
  native: false,
  contract,
  rateSymbol: symbol,
  peg: symbol === 'EURC' ? 'EUR' : ['USDT', 'USDC', 'DAI', 'PYUSD', 'RLUSD'].includes(symbol) ? 'USD' : undefined,
  color: TOKEN_COLORS[symbol] ?? '#64748b',
  rank: TOKEN_RANK[symbol] ?? 50,
  ...extra,
})

const TOKEN_COLORS: Record<string, string> = {
  USDT: '#26a17b',
  USDC: '#2775ca',
  DAI: '#f5ac37',
  PYUSD: '#0033a0',
  EURC: '#2775ca',
  RLUSD: '#0a1f44',
}
const TOKEN_RANK: Record<string, number> = { USDT: 2, USDC: 3, DAI: 20, PYUSD: 21, EURC: 22, RLUSD: 23 }

const native = (code: string, symbol: string, name: string, chain: string, decimals: number, color: string, rank: number, rateSymbol = symbol): AssetDef => ({
  code,
  symbol,
  name,
  chain,
  decimals,
  native: true,
  rateSymbol,
  color,
  rank,
})

export const ASSETS: AssetDef[] = [
  // UTXO
  native('BTC', 'BTC', 'Bitcoin', 'bitcoin', 8, '#f7931a', 1),
  native('BTC_LIGHTNING', 'BTC', 'Bitcoin (Lightning)', 'lightning', 8, '#792ee5', 1, 'BTC'),
  native('LTC', 'LTC', 'Litecoin', 'litecoin', 8, '#345d9d', 10),
  native('DOGE', 'DOGE', 'Dogecoin', 'dogecoin', 8, '#c2a633', 11),
  native('BCH', 'BCH', 'Bitcoin Cash', 'bitcoin-cash', 8, '#0ac18e', 12),
  native('DASH', 'DASH', 'Dash', 'dash', 8, '#008ce7', 13),
  native('ZEC', 'ZEC', 'Zcash', 'zcash', 8, '#f4b728', 14),
  // EVM natives
  native('ETH', 'ETH', 'Ether', 'ethereum', 18, '#627eea', 4),
  native('BNB', 'BNB', 'BNB', 'bsc', 18, '#f0b90b', 6),
  native('POL', 'POL', 'Polygon Ecosystem Token', 'polygon', 18, '#8247e5', 8),
  native('ETH_ARBITRUM', 'ETH', 'Ether (Arbitrum)', 'arbitrum', 18, '#28a0f0', 5, 'ETH'),
  native('ETH_OPTIMISM', 'ETH', 'Ether (OP Mainnet)', 'optimism', 18, '#ff0420', 5, 'ETH'),
  native('ETH_BASE', 'ETH', 'Ether (Base)', 'base', 18, '#0052ff', 5, 'ETH'),
  native('ETH_LINEA', 'ETH', 'Ether (Linea)', 'linea', 18, '#121212', 5, 'ETH'),
  native('AVAX', 'AVAX', 'Avalanche', 'avalanche', 18, '#e84142', 9),
  // Others
  native('TRX', 'TRX', 'TRON', 'tron', 6, '#ff060a', 7),
  native('SOL', 'SOL', 'Solana', 'solana', 9, '#9945ff', 4),
  native('TON', 'TON', 'Toncoin', 'ton', 9, '#0098ea', 9),
  native('XRP', 'XRP', 'XRP', 'xrp', 6, '#23292f', 9),
  native('XLM', 'XLM', 'Stellar Lumens', 'stellar', 7, '#0f0f0f', 15),
  native('XMR', 'XMR', 'Monero', 'monero', 12, '#ff6600', 10),

  // Ethereum tokens
  token('USDT', 'Tether USD', 'ethereum', 6, { mainnet: '0xdAC17F958D2ee523a2206206994597C13D831ec7' }),
  token('USDC', 'USD Coin', 'ethereum', 6, { mainnet: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', testnet: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' }),
  token('DAI', 'Dai', 'ethereum', 18, { mainnet: '0x6B175474E89094C44Da98b954EedeAC495271d0F' }),
  token('PYUSD', 'PayPal USD', 'ethereum', 6, { mainnet: '0x6c3ea9036406852006290770BEdFcAbA0e23A0e8' }),
  token('EURC', 'Euro Coin', 'ethereum', 6, { mainnet: '0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c' }),
  // BSC (BEP-20 stablecoins use 18 decimals)
  token('USDT', 'Tether USD', 'bsc', 18, { mainnet: '0x55d398326f99059fF775485246999027B3197955', testnet: '0x337610d27c682E347C9cD60BD4b3b107C9d34dDd' }),
  token('USDC', 'USD Coin', 'bsc', 18, { mainnet: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d' }),
  token('DAI', 'Dai', 'bsc', 18, { mainnet: '0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3' }),
  // Polygon
  token('USDT', 'Tether USD', 'polygon', 6, { mainnet: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F' }),
  token('USDC', 'USD Coin', 'polygon', 6, { mainnet: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', testnet: '0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582' }),
  token('DAI', 'Dai', 'polygon', 18, { mainnet: '0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063' }),
  // Arbitrum
  token('USDT', 'Tether USD', 'arbitrum', 6, { mainnet: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9' }),
  token('USDC', 'USD Coin', 'arbitrum', 6, { mainnet: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', testnet: '0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d' }),
  token('DAI', 'Dai', 'arbitrum', 18, { mainnet: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1' }),
  // OP Mainnet
  token('USDT', 'Tether USD', 'optimism', 6, { mainnet: '0x94b008aA00579c1307B0EF2c499aD98a8ce58e58' }),
  token('USDC', 'USD Coin', 'optimism', 6, { mainnet: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', testnet: '0x5fd84259d66Cd46123540766Be93DFE6D43130D7' }),
  token('DAI', 'Dai', 'optimism', 18, { mainnet: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1' }),
  // Base
  token('USDC', 'USD Coin', 'base', 6, { mainnet: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', testnet: '0x036CbD53842c5426634e7929541eC2318f3dCF7e' }),
  token('EURC', 'Euro Coin', 'base', 6, { mainnet: '0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42' }),
  token('DAI', 'Dai', 'base', 18, { mainnet: '0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb' }),
  // Avalanche
  token('USDT', 'Tether USD', 'avalanche', 6, { mainnet: '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7' }),
  token('USDC', 'USD Coin', 'avalanche', 6, { mainnet: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', testnet: '0x5425890298aed601595a70AB815c96711a31Bc65' }),
  // Linea
  token('USDT', 'Tether USD', 'linea', 6, { mainnet: '0xA219439258ca9da29E9Cc4cE5596924745e12B93' }),
  token('USDC', 'USD Coin', 'linea', 6, { mainnet: '0x176211869cA2b568f2A7D4EE941E073a821EE1ff' }),
  // Tron
  token('USDT', 'Tether USD', 'tron', 6, { mainnet: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', testnet: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf' }),
  // Solana (SPL mints)
  token('USDC', 'USD Coin', 'solana', 6, { mainnet: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', testnet: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU' }),
  token('USDT', 'Tether USD', 'solana', 6, { mainnet: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB' }),
  token('PYUSD', 'PayPal USD', 'solana', 6, { mainnet: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo' }),
  token('EURC', 'Euro Coin', 'solana', 6, { mainnet: 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr' }),
  // TON jettons
  token('USDT', 'Tether USD', 'ton', 6, { mainnet: 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs' }),
  // XRP Ledger issued currencies
  token('RLUSD', 'Ripple USD', 'xrp', 6, { mainnet: 'rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De' }, { currencyCode: '524C555344000000000000000000000000000000' }),
  // Stellar
  token('USDC', 'USD Coin', 'stellar', 7, { mainnet: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' }, { currencyCode: 'USDC' }),
]
