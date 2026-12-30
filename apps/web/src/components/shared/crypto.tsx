'use client'

import { Check, Copy, ExternalLink } from 'lucide-react'
import { useState, type ComponentType } from 'react'
import TokenBTC from '@web3icons/react/icons/tokens/TokenBTC'
import TokenETH from '@web3icons/react/icons/tokens/TokenETH'
import TokenUSDT from '@web3icons/react/icons/tokens/TokenUSDT'
import TokenUSDC from '@web3icons/react/icons/tokens/TokenUSDC'
import TokenDAI from '@web3icons/react/icons/tokens/TokenDAI'
import TokenSOL from '@web3icons/react/icons/tokens/TokenSOL'
import TokenTRX from '@web3icons/react/icons/tokens/TokenTRX'
import TokenLTC from '@web3icons/react/icons/tokens/TokenLTC'
import TokenDOGE from '@web3icons/react/icons/tokens/TokenDOGE'
import TokenBCH from '@web3icons/react/icons/tokens/TokenBCH'
import TokenDASH from '@web3icons/react/icons/tokens/TokenDASH'
import TokenZEC from '@web3icons/react/icons/tokens/TokenZEC'
import TokenBNB from '@web3icons/react/icons/tokens/TokenBNB'
import TokenPOL from '@web3icons/react/icons/tokens/TokenPOL'
import TokenAVAX from '@web3icons/react/icons/tokens/TokenAVAX'
import TokenXRP from '@web3icons/react/icons/tokens/TokenXRP'
import TokenXLM from '@web3icons/react/icons/tokens/TokenXLM'
import TokenXMR from '@web3icons/react/icons/tokens/TokenXMR'
import TokenPYUSD from '@web3icons/react/icons/tokens/TokenPYUSD'
import TokenEURC from '@web3icons/react/icons/tokens/TokenEURC'
import NetworkBitcoin from '@web3icons/react/icons/networks/NetworkBitcoin'
import NetworkLitecoin from '@web3icons/react/icons/networks/NetworkLitecoin'
import NetworkEthereum from '@web3icons/react/icons/networks/NetworkEthereum'
import NetworkBinanceSmartChain from '@web3icons/react/icons/networks/NetworkBinanceSmartChain'
import NetworkPolygon from '@web3icons/react/icons/networks/NetworkPolygon'
import NetworkArbitrumOne from '@web3icons/react/icons/networks/NetworkArbitrumOne'
import NetworkOptimism from '@web3icons/react/icons/networks/NetworkOptimism'
import NetworkBase from '@web3icons/react/icons/networks/NetworkBase'
import NetworkAvalanche from '@web3icons/react/icons/networks/NetworkAvalanche'
import NetworkLinea from '@web3icons/react/icons/networks/NetworkLinea'
import NetworkTron from '@web3icons/react/icons/networks/NetworkTron'
import NetworkSolana from '@web3icons/react/icons/networks/NetworkSolana'
import NetworkTon from '@web3icons/react/icons/networks/NetworkTon'
import NetworkXrp from '@web3icons/react/icons/networks/NetworkXrp'
import NetworkStellar from '@web3icons/react/icons/networks/NetworkStellar'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

const GLYPHS: Record<string, string> = {
  BTC: '₿', ETH: 'Ξ', USDT: '₮', USDC: '$', DAI: '◈', SOL: '◎', TRX: 'T', LTC: 'Ł', DOGE: 'Ð', BCH: 'Ƀ', DASH: 'D', ZEC: 'ⓩ',
  BNB: 'B', POL: 'P', AVAX: 'A', TON: '◇', XRP: '✕', XLM: '✦', XMR: 'ɱ', PYUSD: 'P', EURC: '€', RLUSD: 'R',
}
const COLORS: Record<string, string> = {
  BTC: '#f7931a', ETH: '#627eea', USDT: '#26a17b', USDC: '#2775ca', DAI: '#f5ac37', SOL: '#9945ff', TRX: '#ff060a', LTC: '#345d9d', DOGE: '#c2a633', BCH: '#0ac18e',
  DASH: '#008ce7', ZEC: '#f4b728', BNB: '#f0b90b', POL: '#8247e5', AVAX: '#e84142', TON: '#0098ea', XRP: '#23292f', XLM: '#0f0f0f', XMR: '#ff6600', PYUSD: '#0033a0', EURC: '#2775ca', RLUSD: '#0a1f44',
}
export const CHAIN_COLORS: Record<string, string> = {
  bitcoin: '#f7931a', litecoin: '#345d9d', dogecoin: '#c2a633', 'bitcoin-cash': '#0ac18e', dash: '#008ce7', zcash: '#f4b728', ethereum: '#627eea', bsc: '#f0b90b', polygon: '#8247e5',
  arbitrum: '#28a0f0', optimism: '#ff0420', base: '#0052ff', avalanche: '#e84142', linea: '#121212', tron: '#ff060a', solana: '#9945ff', ton: '#0098ea', xrp: '#23292f', stellar: '#0f0f0f', monero: '#ff6600', lightning: '#792ee5',
}
export const CHAIN_SHORT: Record<string, string> = {
  bitcoin: 'BTC', litecoin: 'LTC', dogecoin: 'DOGE', 'bitcoin-cash': 'BCH', dash: 'DASH', zcash: 'ZEC', ethereum: 'ETH', bsc: 'BSC', polygon: 'POL', arbitrum: 'ARB', optimism: 'OP', base: 'BASE',
  avalanche: 'AVAX', linea: 'LINEA', tron: 'TRON', solana: 'SOL', ton: 'TON', xrp: 'XRPL', stellar: 'XLM', monero: 'XMR', lightning: '⚡',
}

/** Symbol of an asset code ("USDT_TRON" → "USDT"). */
export const symbolOf = (code: string) => code.split('_')[0]!

/**
 * Real crypto logos from web3icons (MIT, https://web3icons.io). Each icon ships three
 * variants: `background` (white mark on a full brand-colour tile), `branded` (the coloured
 * mark alone) and `mono` (an outline mark in `currentColor`). Add a coin or chain by
 * importing its component here: imports stay per-icon so the bundle never pulls the full set.
 */
type Web3Icon = ComponentType<{ variant?: IconVariant; size?: number | string; className?: string; 'aria-hidden'?: boolean }>
export type IconVariant = 'background' | 'branded' | 'mono'
export type IconShape = 'circle' | 'square'

const TOKEN_ICONS: Record<string, Web3Icon> = {
  BTC: TokenBTC,
  ETH: TokenETH,
  USDT: TokenUSDT,
  USDC: TokenUSDC,
  DAI: TokenDAI,
  SOL: TokenSOL,
  TRX: TokenTRX,
  LTC: TokenLTC,
  DOGE: TokenDOGE,
  BCH: TokenBCH,
  DASH: TokenDASH,
  ZEC: TokenZEC,
  BNB: TokenBNB,
  POL: TokenPOL,
  AVAX: TokenAVAX,
  XRP: TokenXRP,
  XLM: TokenXLM,
  XMR: TokenXMR,
  PYUSD: TokenPYUSD,
  EURC: TokenEURC,
  TON: NetworkTon,
}
const NETWORK_ICONS: Record<string, Web3Icon> = {
  bitcoin: NetworkBitcoin,
  litecoin: NetworkLitecoin,
  ethereum: NetworkEthereum,
  bsc: NetworkBinanceSmartChain,
  polygon: NetworkPolygon,
  arbitrum: NetworkArbitrumOne,
  optimism: NetworkOptimism,
  base: NetworkBase,
  avalanche: NetworkAvalanche,
  linea: NetworkLinea,
  tron: NetworkTron,
  solana: NetworkSolana,
  ton: NetworkTon,
  xrp: NetworkXrp,
  stellar: NetworkStellar,
  // Chains whose own network mark is the coin itself.
  dogecoin: TokenDOGE,
  'bitcoin-cash': TokenBCH,
  dash: TokenDASH,
  zcash: TokenZEC,
  monero: TokenXMR,
}

const shapeClass = (shape: IconShape) => (shape === 'circle' ? 'rounded-full' : 'rounded-[22%]')

/** Coloured letter disc for coins and chains the icon set doesn't cover (RLUSD, Lightning…). */
const Glyph = ({ text, color, size, shape }: { text: string; color: string; size: number; shape: IconShape }) => (
  <span className={cn('flex h-full w-full items-center justify-center font-bold text-white', shapeClass(shape))} style={{ background: color, fontSize: Math.round(size * 0.48), lineHeight: 1 }}>
    {text}
  </span>
)

/** One logo in any variant/shape; `background` is clipped to the shape, the others sit on it bare. */
const LogoMark = ({ Icon, variant, shape, size, fallback }: { Icon?: Web3Icon; variant: IconVariant; shape: IconShape; size: number; fallback: React.ReactNode }) => {
  if (!Icon) return <>{fallback}</>
  return (
    <span className={cn('flex h-full w-full items-center justify-center overflow-hidden', variant === 'background' && shapeClass(shape))}>
      <Icon variant={variant} size={size} className="block h-full w-full" aria-hidden />
    </span>
  )
}

export const AssetIcon = ({
  symbol,
  chain,
  size = 28,
  variant = 'background',
  shape = 'circle',
  className,
}: {
  symbol: string
  chain?: string
  size?: number
  variant?: IconVariant
  shape?: IconShape
  className?: string
}) => {
  const showChain = chain && CHAIN_SHORT[chain] !== symbol
  const badge = Math.round(size * 0.46)
  return (
    <span className={cn('relative inline-flex shrink-0', className)} style={{ width: size, height: size }} title={symbol}>
      <LogoMark Icon={TOKEN_ICONS[symbol]} variant={variant} shape={shape} size={size} fallback={<Glyph text={GLYPHS[symbol] ?? symbol.slice(0, 1)} color={COLORS[symbol] ?? '#64748b'} size={size} shape={shape} />} />
      {showChain && <NetworkIcon chain={chain!} size={badge} className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-white" />}
    </span>
  )
}

/** A chain's own logo (Base, Arbitrum, Tron…), e.g. as the badge on a token or in a network list. */
export const NetworkIcon = ({ chain, size = 20, variant = 'background', shape = 'circle', className }: { chain: string; size?: number; variant?: IconVariant; shape?: IconShape; className?: string }) => (
  <span className={cn('inline-flex shrink-0', shapeClass(shape), className)} style={{ width: size, height: size }} title={chain}>
    <LogoMark
      Icon={NETWORK_ICONS[chain]}
      variant={variant}
      shape={shape}
      size={size}
      fallback={<Glyph text={chain === 'lightning' ? '⚡' : (CHAIN_SHORT[chain] ?? chain).slice(0, 1)} color={CHAIN_COLORS[chain] ?? '#64748b'} size={size} shape={shape} />}
    />
  </span>
)

export const ChainDot = ({ chain, className }: { chain: string; className?: string }) => <span className={cn('inline-block h-2 w-2 rounded-full', className)} style={{ background: CHAIN_COLORS[chain] ?? '#64748b' }} />

/**
 * Address with the first and last characters emphasised: makes address-poisoning
 * lookalikes easy to spot.
 */
export const AddressText = ({ value, className, head = 6, tail = 6, compact = false }: { value: string; className?: string; head?: number; tail?: number; compact?: boolean }) => {
  if (value.length <= head + tail) return <span className={cn('font-ui-mono', className)}>{value}</span>
  if (compact)
    return (
      <span className={cn('whitespace-nowrap font-ui-mono', className)} title={value}>
        <span className="font-semibold text-ink">{value.slice(0, head)}</span>
        <span className="text-subdued">…</span>
        <span className="font-semibold text-ink">{value.slice(-tail)}</span>
      </span>
    )
  return (
    <span className={cn('break-all font-ui-mono', className)}>
      <span className="font-semibold text-ink">{value.slice(0, head)}</span>
      <span className="text-secondary-text">{value.slice(head, -tail)}</span>
      <span className="font-semibold text-ink">{value.slice(-tail)}</span>
    </span>
  )
}

export const CopyButton = ({ value, label = 'Copy', className }: { value: string; label?: string; className?: string }) => {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      aria-label={label}
      onClick={async () => {
        await navigator.clipboard.writeText(value).catch(() => undefined)
        setCopied(true)
        toast.success('Copied to clipboard')
        setTimeout(() => setCopied(false), 1500)
      }}
      className={cn('inline-flex shrink-0 items-center justify-center rounded p-1 text-subdued hover:bg-surface-hover hover:text-ink', className)}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-status-success-fg" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  )
}

export const ExplorerLink = ({ href, children }: { href: string | null | undefined; children: React.ReactNode }) =>
  href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:text-primary-hover">
      {children}
      <ExternalLink className="h-3 w-3" />
    </a>
  ) : (
    <>{children}</>
  )
