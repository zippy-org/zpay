'use client'

import { ArrowLeft, Check, ChevronRight, KeyRound, Loader2, Network, ShieldCheck, Sparkles, Zap } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AddressText, AssetIcon, CHAIN_COLORS, symbolOf } from '@/components/shared/crypto'
import { ChoiceCard, Field, FormGrid, SimpleSelect } from '@/components/shared/form'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { api, type RouterOutputs } from '@/lib/trpc'
import { cn } from '@/lib/utils'
import { SeedGenerator } from './SeedGenerator'

type Registry = RouterOutputs['wallets']['registry']
type Kind = 'xpub' | 'smartsweep' | 'memo' | 'lightning' | 'monero'

const GROUPS: Array<{ title: string; chains: string[] }> = [
  { title: 'Most used for payments', chains: ['tron', 'ethereum', 'base', 'bsc', 'solana', 'bitcoin', 'lightning', 'polygon'] },
  { title: 'Ethereum layer 2 & EVM', chains: ['arbitrum', 'optimism', 'avalanche', 'linea'] },
  { title: 'Bitcoin family', chains: ['litecoin', 'dogecoin', 'bitcoin-cash', 'dash', 'zcash'] },
  { title: 'Other networks', chains: ['ton', 'xrp', 'stellar', 'monero'] },
]

const KIND_COPY: Record<Kind, { title: string; description: string; badge?: string; icon: typeof ShieldCheck }> = {
  smartsweep: { title: 'SmartSweep (cold wallet address)', description: 'Paste the address of any wallet you own. Each payment gets a unique deposit contract address that can only forward funds to your wallet. No key on the server.', badge: 'Recommended', icon: ShieldCheck },
  xpub: { title: 'Extended public key (xpub)', description: 'Watch-only: a fresh address is derived for every payment from your xpub/zpub or output descriptor. Funds land directly in your wallet.', icon: KeyRound },
  memo: { title: 'Single address + payment reference', description: 'Customers pay your address with a unique reference (Solana Pay reference, TON comment, XRP destination tag, Stellar memo). No sweeping ever.', icon: Network },
  lightning: { title: 'Your Lightning node', description: 'LND, Core Lightning or LNbits. Instant, final payments with an invoice per checkout.', icon: Zap },
  monero: { title: 'monero-wallet-rpc (view-only)', description: 'A subaddress is created for each payment by your own view-only wallet RPC.', icon: ShieldCheck },
}

const ChainButton = ({ chain, registry, onSelect }: { chain: Registry['chains'][number]; registry: Registry; onSelect: () => void }) => {
  const assets = registry.assets.filter(asset => asset.chain === chain.id)
  return (
    <button type="button" onClick={onSelect} className="group flex items-center gap-3 rounded-lg bg-white p-3 text-left shadow-[0_0_0_1px_var(--border)] transition-shadow hover:shadow-[0_0_0_1px_var(--input),0_2px_6px_rgba(0,0,0,0.06)]">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-body font-bold text-white" style={{ background: CHAIN_COLORS[chain.id] ?? chain.color }}>
        {chain.id === 'lightning' ? '⚡' : chain.name.slice(0, 1)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-semibold text-ink">{chain.name}</span>
        <span className="block truncate text-caption text-subdued">{assets.map(asset => asset.symbol).filter((symbol, index, all) => all.indexOf(symbol) === index).join(' · ')}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-subdued transition-transform group-hover:translate-x-0.5" />
    </button>
  )
}

export const WalletWizard = ({ livemode, onCreated, compact }: { livemode: boolean; onCreated: (walletId: string) => void; compact?: boolean }) => {
  const registry = api.wallets.registry.useQuery()
  const utils = api.useUtils()
  const [chainId, setChainId] = useState<string | null>(null)
  const [kind, setKind] = useState<Kind | null>(null)
  const [xpub, setXpub] = useState('')
  const [xpubSource, setXpubSource] = useState<'paste' | 'generate'>('paste')
  const [scriptType, setScriptType] = useState<string>('')
  const [collector, setCollector] = useState('')
  const [address, setAddress] = useState('')
  const [lnImpl, setLnImpl] = useState<'lnd' | 'cln' | 'lnbits'>('lnbits')
  const [lnUrl, setLnUrl] = useState('')
  const [lnSecret, setLnSecret] = useState('')
  const [xmrUrl, setXmrUrl] = useState('')
  const [xmrUser, setXmrUser] = useState('')
  const [xmrPassword, setXmrPassword] = useState('')
  const [label, setLabel] = useState('')
  const [selectedAssets, setSelectedAssets] = useState<string[] | null>(null)
  const [preview, setPreview] = useState<string[] | null>(null)
  const [confirmed, setConfirmed] = useState(false)

  const network = livemode ? 'mainnet' : 'testnet'
  const chain = registry.data?.chains.find(entry => entry.id === chainId)
  const chainAssets = useMemo(() => (registry.data?.assets ?? []).filter(asset => asset.chain === chainId && asset.networks.includes(network)).sort((a, b) => a.rank - b.rank), [registry.data, chainId, network])
  const assets = selectedAssets ?? chainAssets.map(asset => asset.code)

  const input = () => ({
    chain: chainId!,
    kind: kind!,
    label: label || undefined,
    assets,
    xpub: kind === 'xpub' ? xpub : undefined,
    scriptType: kind === 'xpub' && scriptType ? (scriptType as 'p2wpkh') : undefined,
    collector: kind === 'smartsweep' ? collector : undefined,
    address: kind === 'memo' ? address : undefined,
    lightning: kind === 'lightning' ? { implementation: lnImpl, url: lnUrl, secret: lnSecret } : undefined,
    monero: kind === 'monero' ? { url: xmrUrl, username: xmrUser || undefined, password: xmrPassword || undefined } : undefined,
  })

  const previewMutation = api.wallets.preview.useMutation({ onSuccess: result => setPreview(result.preview), onError: error => toast.error(error.message) })
  const create = api.wallets.create.useMutation({
    onSuccess: async wallet => {
      await utils.wallets.invalidate()
      await utils.stores.current.invalidate()
      toast.success(`${chain?.name} wallet added`)
      onCreated(wallet.id)
    },
  })

  const onXpub = useCallback((value: string) => setXpub(value), [])

  const reset = (level: 'chain' | 'kind') => {
    if (level === 'chain') {
      setChainId(null)
      setSelectedAssets(null)
    }
    setKind(null)
    setPreview(null)
    setConfirmed(false)
    setXpub('')
  }

  if (!registry.data) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-subdued" /></div>

  // ── Step 1: network ──
  if (!chain) {
    return (
      <div className="flex flex-col gap-6">
        {GROUPS.map(group => (
          <div key={group.title}>
            <div className="mb-2 text-caption font-semibold uppercase tracking-wide text-subdued">{group.title}</div>
            <div className={cn('grid grid-cols-1 gap-2 sm:grid-cols-2', !compact && 'lg:grid-cols-3')}>
              {group.chains.map(id => {
                const entry = registry.data.chains.find(candidate => candidate.id === id)
                return entry ? (
                  <ChainButton
                    key={id}
                    chain={entry}
                    registry={registry.data}
                    onSelect={() => {
                      setChainId(id)
                      if (entry.walletKinds.length === 1) setKind(entry.walletKinds[0] as Kind)
                    }}
                  />
                ) : null
              })}
            </div>
          </div>
        ))}
      </div>
    )
  }

  // ── Step 2: strategy ──
  if (!kind) {
    return (
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => reset('chain')} className="inline-flex w-fit items-center gap-1 text-body font-semibold text-primary">
          <ArrowLeft className="h-3.5 w-3.5" /> {chain.name}
        </button>
        <div className="text-body text-copy">How should {chain.name} payments reach you?</div>
        {chain.walletKinds.map(entry => {
          const copy = KIND_COPY[entry as Kind]
          const Icon = copy.icon
          return <ChoiceCard key={entry} selected={false} onSelect={() => setKind(entry as Kind)} title={copy.title} description={copy.description} badge={copy.badge ? <Badge variant="success">{copy.badge}</Badge> : undefined} icon={<Icon className="h-5 w-5 text-primary" />} />
        })}
      </div>
    )
  }

  // ── Step 3: configuration + verification ──
  const ready =
    (kind === 'xpub' && xpub.length > 20) ||
    (kind === 'smartsweep' && collector.length > 20) ||
    (kind === 'memo' && address.length > 10) ||
    (kind === 'lightning' && lnUrl && lnSecret) ||
    (kind === 'monero' && xmrUrl)
  return (
    <div className="flex flex-col gap-5">
      <button type="button" onClick={() => (chain.walletKinds.length > 1 ? reset('kind') : reset('chain'))} className="inline-flex w-fit items-center gap-1 text-body font-semibold text-primary">
        <ArrowLeft className="h-3.5 w-3.5" /> {chain.name} · {KIND_COPY[kind].title}
      </button>

      {kind === 'smartsweep' && (
        <Field label={`Your ${chain.name} wallet address`} hint="Funds are forwarded here. Use a cold wallet or hardware wallet address you control (it works on every EVM chain).">
          <Input value={collector} onChange={event => (setCollector(event.target.value.trim()), setPreview(null))} placeholder="0x…" className="font-ui-mono" />
        </Field>
      )}

      {kind === 'memo' && (
        <Field label={`Your ${chain.name} address`} hint={chain.family === 'xrp' ? 'Exchanges require the destination tag: ZPay always shows it to the customer.' : 'This address receives every payment; ZPay matches them with a unique reference.'}>
          <Input value={address} onChange={event => (setAddress(event.target.value.trim()), setPreview(null))} className="font-ui-mono" />
        </Field>
      )}

      {kind === 'xpub' && (
        <>
          <div className="inline-flex w-fit rounded-md bg-surface-subdued p-0.5">
            {(['paste', 'generate'] as const).map(source => (
              <button key={source} type="button" onClick={() => (setXpubSource(source), setXpub(''), setPreview(null))} className={cn('h-7 rounded-[5px] px-3 text-body font-semibold', xpubSource === source ? 'bg-white text-ink shadow-xs' : 'text-secondary-text')}>
                {source === 'paste' ? 'Paste my xpub' : 'Create a wallet'}
              </button>
            ))}
          </div>
          {xpubSource === 'paste' ? (
            <Field label="Extended public key or descriptor" hint="xpub, ypub, zpub, tpub, vpub, Ltub… or wpkh([fingerprint/84'/0'/0']xpub…/0/*). Never paste a private key or seed.">
              <Textarea rows={3} spellCheck={false} value={xpub} onChange={event => (setXpub(event.target.value.trim()), setPreview(null))} className="font-ui-mono" placeholder="zpub6r…" />
            </Field>
          ) : (
            <SeedGenerator chain={chain.family === 'evm' ? 'ethereum' : chain.id} livemode={livemode} onXpub={onXpub} />
          )}
          {chain.scriptTypes.length > 1 && (
            <Field label="Address type" hint="Leave on automatic to follow the key's prefix (zpub = native SegWit).">
              <SimpleSelect
                value={scriptType || 'auto'}
                onChange={value => (setScriptType(value === 'auto' ? '' : value), setPreview(null))}
                options={[{ value: 'auto', label: 'Automatic' }, ...chain.scriptTypes.map(type => ({ value: type, label: { p2wpkh: 'Native SegWit (bc1q…)', p2tr: 'Taproot (bc1p…)', 'p2sh-p2wpkh': 'Nested SegWit (3…)', p2pkh: 'Legacy (1…)' }[type] ?? type }))]}
              />
            </Field>
          )}
        </>
      )}

      {kind === 'lightning' && (
        <>
          <Field label="Node software">
            <SimpleSelect value={lnImpl} onChange={value => setLnImpl(value as typeof lnImpl)} options={[{ value: 'lnbits', label: 'LNbits (wallet invoice key)' }, { value: 'lnd', label: 'LND REST (invoice macaroon, hex)' }, { value: 'cln', label: 'Core Lightning clnrest (rune)' }]} />
          </Field>
          <FormGrid>
            <Field label="REST URL">
              <Input value={lnUrl} onChange={event => setLnUrl(event.target.value.trim())} placeholder="https://node.example.com:8080" />
            </Field>
            <Field label={lnImpl === 'lnd' ? 'Invoice macaroon (hex)' : lnImpl === 'cln' ? 'Rune' : 'Invoice/read key'} hint="Use a key that can only create invoices.">
              <Input type="password" value={lnSecret} onChange={event => setLnSecret(event.target.value.trim())} />
            </Field>
          </FormGrid>
        </>
      )}

      {kind === 'monero' && (
        <>
          <Field label="monero-wallet-rpc URL" hint="Run it with a view-only wallet: monero-wallet-rpc --wallet-file view --rpc-login user:pass">
            <Input value={xmrUrl} onChange={event => setXmrUrl(event.target.value.trim())} placeholder="http://127.0.0.1:18082" />
          </Field>
          <FormGrid>
            <Field label="RPC username" optional>
              <Input value={xmrUser} onChange={event => setXmrUser(event.target.value)} />
            </Field>
            <Field label="RPC password" optional>
              <Input type="password" value={xmrPassword} onChange={event => setXmrPassword(event.target.value)} />
            </Field>
          </FormGrid>
        </>
      )}

      {chainAssets.length > 1 && (
        <Field label="Accept" hint="Tokens of this network to offer at checkout.">
          <div className="flex flex-wrap gap-1.5">
            {chainAssets.map(asset => {
              const checked = assets.includes(asset.code)
              return (
                <button
                  key={asset.code}
                  type="button"
                  onClick={() => setSelectedAssets(checked ? assets.filter(code => code !== asset.code) : [...assets, asset.code])}
                  className={cn('inline-flex h-8 items-center gap-1.5 rounded-full pl-1 pr-3 text-body font-semibold transition-shadow', checked ? 'bg-status-info-bg text-status-info-fg shadow-[0_0_0_1px_var(--info-border)]' : 'bg-white text-secondary-text shadow-[0_0_0_1px_var(--border)]')}
                >
                  <AssetIcon symbol={symbolOf(asset.code)} chain={asset.native ? undefined : asset.chain} size={22} />
                  {asset.symbol}
                  {checked && <Check className="h-3.5 w-3.5" />}
                </button>
              )
            })}
          </div>
        </Field>
      )}

      <Field label="Label" optional>
        <Input value={label} onChange={event => setLabel(event.target.value)} placeholder={`${chain.name} treasury`} />
      </Field>

      {preview ? (
        <div className="rounded-lg bg-surface-subdued p-4">
          <div className="mb-2 flex items-center gap-1.5 text-body font-semibold text-ink">
            <Sparkles className="h-4 w-4 text-primary" />
            {kind === 'xpub' ? 'Check these addresses in your wallet' : kind === 'smartsweep' ? 'Sample deposit addresses (forward to your wallet)' : kind === 'lightning' ? 'Connected node' : 'Receiving address'}
          </div>
          <ol className="flex flex-col gap-1">
            {preview.map((entry, index) => (
              <li key={entry} className="flex gap-2 text-body">
                {preview.length > 1 && <span className="w-5 text-right text-subdued">{index}</span>}
                <AddressText value={entry} />
              </li>
            ))}
          </ol>
          {kind === 'xpub' && (
            <label className="mt-3 flex items-start gap-2 text-caption text-copy">
              <Checkbox checked={confirmed} onCheckedChange={checked => setConfirmed(Boolean(checked))} className="mt-0.5" />
              These are the first receiving addresses shown by my wallet (derivation …/0/0 onwards).
            </label>
          )}
        </div>
      ) : null}

      <div className="flex justify-end gap-2">
        {!preview ? (
          <Button size="md" disabled={!ready || previewMutation.isPending} onClick={() => previewMutation.mutate(input())}>
            {previewMutation.isPending && <Loader2 className="animate-spin" />}
            {kind === 'lightning' || kind === 'monero' ? 'Test connection' : 'Verify'}
          </Button>
        ) : (
          <Button size="md" disabled={(kind === 'xpub' && !confirmed) || !assets.length || create.isPending} onClick={() => create.mutate(input())}>
            {create.isPending && <Loader2 className="animate-spin" />}Add wallet
          </Button>
        )}
      </div>
    </div>
  )
}
