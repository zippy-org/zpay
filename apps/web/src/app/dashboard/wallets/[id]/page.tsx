'use client'

import { Archive, CheckCircle2, ExternalLink, Flame, KeyRound, Loader2, Rocket, Wallet } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { injectedEthereum, sendContractCall } from '@/components/checkout/wallet'
import { WALLET_KINDS } from '@/components/features/wallets/labels'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { AddressText, AssetIcon, CHAIN_COLORS, CopyButton, ExplorerLink, symbolOf } from '@/components/shared/crypto'
import { Field, FormGrid } from '@/components/shared/form'
import { CopyableId, DetailLayout, EmptyState, formatDateTime, formatRelative, InfoBanner, PageHeader, Property, PropertyList, Section } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { api, type RouterOutputs } from '@/lib/trpc'

type WalletDetail = RouterOutputs['wallets']['get']

const walletError = (error: unknown) => (error instanceof Error && error.message === 'NO_WALLET' ? 'No browser wallet detected. Install MetaMask, Rabby or Coinbase Wallet.' : error instanceof Error ? error.message : String(error))

/** SmartSweep: factory deployment, sweeping deposits and optional gas-key automation. */
const SmartSweepPanel = ({ detail }: { detail: WalletDetail }) => {
  const { wallet } = detail
  const utils = api.useUtils()
  const confirm = useConfirm()
  const factory = api.wallets.factoryStatus.useQuery({ chain: wallet.chain }, { retry: false })
  const sweepable = api.wallets.sweepable.useQuery({ walletId: wallet.id }, { retry: false })
  const sweeps = api.wallets.sweeps.useQuery({ walletId: wallet.id })
  const buildSweep = api.wallets.buildSweep.useMutation()
  const recordSweep = api.wallets.recordSweep.useMutation()
  const setHot = api.wallets.setHotWallet.useMutation({ onSuccess: async result => (await utils.wallets.get.invalidate({ id: wallet.id }), toast.success(result.gasAddress ? 'Automation enabled' : 'Automation disabled')) })
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState<'deploy' | 'sweep' | null>(null)
  const [gasKey, setGasKey] = useState('')
  const gasAddress = wallet.config.gasAddress as string | undefined
  const [minUsd, setMinUsd] = useState(String((wallet.config.autoSweepMinUsd as number | undefined) ?? 50))
  const rows = sweepable.data?.rows ?? []
  useEffect(() => setSelected(rows.filter(row => !row.sweptAt).map(row => row.id)), [sweepable.data]) // eslint-disable-line react-hooks/exhaustive-deps

  const deploy = async () => {
    if (!factory.data) return
    setBusy('deploy')
    try {
      const hash = await sendContractCall({ chainId: factory.data.chainId, to: factory.data.deployTransaction.to, data: factory.data.deployTransaction.data })
      toast.success('Factory deployment sent', { description: `${hash.slice(0, 12)}… It is live once mined.` })
      setTimeout(() => factory.refetch(), 15_000)
    } catch (error) {
      toast.error('Deployment not sent', { description: walletError(error) })
    } finally {
      setBusy(null)
    }
  }
  const sweep = async () => {
    setBusy('sweep')
    try {
      const tx = await buildSweep.mutateAsync({ walletId: wallet.id, addressIds: selected })
      const hash = await sendContractCall({ chainId: tx.chainId, to: tx.to, data: tx.data })
      await recordSweep.mutateAsync({ walletId: wallet.id, addressIds: selected, txid: hash })
      await utils.wallets.invalidate()
      toast.success(`Sweeping ${selected.length} address${selected.length > 1 ? 'es' : ''}`, { description: 'Funds arrive at your collector address once the transaction is mined.' })
    } catch (error) {
      toast.error('Sweep not sent', { description: walletError(error) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Section title="SmartSweep factory" size="md">
        {factory.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : factory.error ? (
          <InfoBanner tone="warning">Cannot reach the {wallet.chain} RPC: {factory.error.message}. Configure an endpoint in Server admin → Chains.</InfoBanner>
        ) : factory.data?.deployed ? (
          <div className="flex items-center gap-3 rounded-lg bg-status-success-bg px-4 py-3 text-body text-status-success-fg">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Factory live at <AddressText value={factory.data.factory} compact className="text-body" /> on {factory.data.network}. Deposit addresses work even before their contract exists.
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-lg bg-surface-subdued p-4">
            <p className="text-body text-copy">
              The factory contract is not deployed on this network yet. Payments are already received safely (addresses are deterministic), but sweeping requires the factory. Deploying is a one-time, permissionless transaction that anybody can make: the address is the same on every EVM chain.
            </p>
            <Button className="self-start" onClick={deploy} disabled={busy === 'deploy'}>
              {busy === 'deploy' ? <Loader2 className="animate-spin" /> : <Rocket />} Deploy with browser wallet
            </Button>
          </div>
        )}
      </Section>

      <Section
        title="Funds to sweep"
        size="md"
        actions={
          rows.length > 0 && (
            <Button onClick={sweep} disabled={!selected.length || busy === 'sweep' || !factory.data?.deployed}>
              {busy === 'sweep' ? <Loader2 className="animate-spin" /> : <Flame />} Sweep {selected.length} to collector
            </Button>
          )
        }
      >
        {sweepable.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : sweepable.error ? (
          <p className="text-body text-subdued">Balances unavailable: {sweepable.error.message}</p>
        ) : rows.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <Checkbox checked={selected.length === rows.length} onCheckedChange={checked => setSelected(checked === true ? rows.map(row => row.id) : [])} aria-label="Select all" />
                </TableHead>
                <TableHead>Deposit address</TableHead>
                <TableHead>Holds</TableHead>
                <TableHead>Payment</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(row => (
                <TableRow key={row.id}>
                  <TableCell>
                    <Checkbox checked={selected.includes(row.id)} onCheckedChange={checked => setSelected(current => (checked === true ? [...current, row.id] : current.filter(id => id !== row.id)))} aria-label="Select address" />
                  </TableCell>
                  <TableCell>
                    <AddressText value={row.address} compact className="text-caption" />
                  </TableCell>
                  <TableCell className="tabular-nums">{row.holdings.map(holding => `${holding.amount} ${symbolOf(holding.asset)}`).join(' + ')}</TableCell>
                  <TableCell>
                    {row.invoiceId ? (
                      <Link href={`/dashboard/payments/${row.invoiceId}`} className="font-semibold text-primary">
                        View
                      </Link>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-body text-subdued">Nothing to sweep: every deposit address is empty.</p>
        )}
        {sweeps.data?.length ? (
          <div className="mt-4 flex flex-col gap-1.5">
            <div className="text-caption font-semibold uppercase tracking-wide text-subdued">Recent sweeps</div>
            {sweeps.data.slice(0, 5).map(entry => (
              <div key={entry.id} className="flex items-center justify-between gap-3 text-body">
                <ExplorerLink href={entry.explorerUrl}>
                  <span className="font-ui-mono text-caption">{entry.txid.slice(0, 12)}…</span>
                </ExplorerLink>
                <span className="text-caption text-secondary-text">
                  {entry.addresses} addresses · {entry.initiator === 'hot_wallet' ? 'automatic' : 'manual'} · {formatRelative(entry.createdAt)}
                </span>
                <Badge variant={entry.status === 'confirmed' ? 'success' : entry.status === 'failed' ? 'destructive' : 'info'}>{entry.status}</Badge>
              </div>
            ))}
          </div>
        ) : null}
      </Section>

      <Section title="Automatic sweeping" size="md">
        <div className="flex flex-col gap-3 rounded-lg bg-white p-4 shadow-[0_0_0_1px_var(--border)]">
          <p className="text-body text-copy">
            Optional: give ZPay a <strong>gas-only</strong> key so the worker sweeps deposits for you. That key can only pay fees and trigger sweeps: funds always go to your collector address, never to the gas wallet.
          </p>
          {gasAddress ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-body">
                <KeyRound className="h-4 w-4 text-status-success-fg" /> Gas wallet <AddressText value={gasAddress} compact className="text-body" />
                <CopyButton value={gasAddress} label="Copy gas address" />
              </span>
              <Button variant="outline" onClick={async () => (await confirm({ title: 'Disable automatic sweeping?', description: 'The encrypted gas key is deleted from the server.', confirmLabel: 'Disable', destructive: true })) && setHot.mutate({ walletId: wallet.id, privateKey: null })}>
                Disable
              </Button>
            </div>
          ) : (
            <Field label="Gas wallet private key" hint="Create a fresh wallet, fund it with a little native coin for fees. Stored encrypted (AES-256-GCM).">
              <Input type="password" autoComplete="off" className="font-ui-mono" value={gasKey} onChange={event => setGasKey(event.target.value.trim())} placeholder="0x…" />
            </Field>
          )}
          <FormGrid>
            <Field label="Sweep when a deposit is worth at least (USD)">
              <Input inputMode="numeric" value={minUsd} onChange={event => setMinUsd(event.target.value.replace(/\D/g, ''))} />
            </Field>
          </FormGrid>
          <Button className="self-start" variant={gasAddress ? 'outline' : 'default'} disabled={setHot.isPending || (!gasAddress && gasKey.length < 64) || !Number(minUsd)} onClick={() => setHot.mutate({ walletId: wallet.id, privateKey: gasAddress ? undefined : gasKey, minUsd: Number(minUsd) }, { onSuccess: () => setGasKey('') })}>
            {gasAddress ? 'Save threshold' : 'Enable automatic sweeping'}
          </Button>
        </div>
      </Section>
    </>
  )
}

export default function WalletDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const utils = api.useUtils()
  const confirm = useConfirm()
  const detail = api.wallets.get.useQuery({ id })
  const registry = api.wallets.registry.useQuery()
  const tokens = api.wallets.customTokens.useQuery()
  const update = api.wallets.update.useMutation({ onSuccess: async () => (await utils.wallets.invalidate(), toast.success('Wallet saved')) })
  const archive = api.wallets.archive.useMutation({ onSuccess: async () => (await utils.wallets.invalidate(), toast.success('Wallet archived'), router.push('/dashboard/wallets')) })
  const [label, setLabel] = useState('')
  const [confirmations, setConfirmations] = useState('')
  const [assets, setAssets] = useState<string[]>([])
  useEffect(() => {
    if (!detail.data) return
    setLabel(detail.data.wallet.label ?? '')
    setConfirmations(detail.data.wallet.confirmations === null ? '' : String(detail.data.wallet.confirmations))
    setAssets(detail.data.wallet.assets)
  }, [detail.data])
  const chain = registry.data?.chains.find(entry => entry.id === detail.data?.wallet.chain)
  const available = useMemo(() => {
    if (!detail.data || !registry.data) return []
    const network = detail.data.network
    const builtIn = registry.data.assets.filter(asset => asset.chain === detail.data!.wallet.chain && asset.networks.includes(network)).map(asset => ({ code: asset.code, symbol: asset.symbol, name: asset.name }))
    const custom = (tokens.data ?? []).filter(token => token.chain === detail.data!.wallet.chain).map(token => ({ code: token.code, symbol: token.symbol, name: token.name }))
    return detail.data.wallet.kind === 'lightning' ? builtIn.filter(asset => asset.code === 'BTC_LIGHTNING') : [...builtIn, ...custom]
  }, [detail.data, registry.data, tokens.data])

  if (detail.isLoading) return <Skeleton className="h-72 w-full" />
  if (!detail.data) return <EmptyState title="Wallet not found" />
  const { wallet, addresses } = detail.data
  const defaultConfirmations = chain?.defaultConfirmations[detail.data.network]
  const dirty = label !== (wallet.label ?? '') || confirmations !== (wallet.confirmations === null ? '' : String(wallet.confirmations)) || assets.join() !== wallet.assets.join()

  return (
    <>
      <PageHeader
        breadcrumb={{ label: 'Wallets', href: '/dashboard/wallets' }}
        title={
          <span className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full text-white" style={{ background: CHAIN_COLORS[wallet.chain] ?? '#64748b' }}>
              <Wallet className="h-4 w-4" />
            </span>
            {wallet.label || chain?.name || wallet.chain}
          </span>
        }
        titleAdornment={wallet.archived ? <Badge variant="neutral">Archived</Badge> : wallet.enabled ? <Badge variant="success">Accepting payments</Badge> : <Badge variant="neutral">Paused</Badge>}
        actions={
          !wallet.archived && (
            <>
              <label className="mr-2 flex items-center gap-2 text-body text-ink">
                <Switch checked={wallet.enabled} onCheckedChange={enabled => update.mutate({ id, enabled })} /> Enabled
              </label>
              <Button variant="outline" onClick={async () => (await confirm({ title: 'Archive this wallet?', description: 'Its assets disappear from checkout. Payments in progress keep being watched until they settle.', confirmLabel: 'Archive wallet', destructive: true })) && archive.mutate({ id })}>
                <Archive /> Archive
              </Button>
            </>
          )
        }
      />
      <DetailLayout
        aside={
          <PropertyList>
            <Property label="Wallet ID">
              <CopyableId value={wallet.id} />
            </Property>
            <Property label="Chain">{chain ? `${chain.name} · ${detail.data.network === 'mainnet' ? chain.networks.mainnet : chain.networks.testnet}` : wallet.chain}</Property>
            <Property label="Strategy">{WALLET_KINDS[wallet.kind]?.label ?? wallet.kind}</Property>
            <Property label="Addresses issued">{wallet.next_index}</Property>
            <Property label="Created">{formatDateTime(wallet.created ? new Date(wallet.created * 1000) : null)}</Property>
          </PropertyList>
        }
      >
        <InfoBanner className="mb-8">{WALLET_KINDS[wallet.kind]?.description}</InfoBanner>

        <Section title="Destination" size="md">
          <PropertyList>
            {wallet.kind === 'xpub' && (
              <>
                <Property label="Extended public key">
                  <span className="flex items-start gap-1">
                    <AddressText value={String(wallet.config.xpub ?? '')} head={10} tail={8} className="text-caption" />
                    <CopyButton value={String(wallet.config.xpub ?? '')} label="Copy xpub" />
                  </span>
                </Property>
                {wallet.config.scriptType ? <Property label="Address type">{String(wallet.config.scriptType).toUpperCase()}</Property> : null}
                {wallet.config.fingerprint ? <Property label="Fingerprint">{String(wallet.config.fingerprint)}</Property> : null}
              </>
            )}
            {wallet.kind === 'smartsweep' && (
              <Property label="Collector (your address)">
                <span className="flex items-start gap-1">
                  <AddressText value={String(wallet.config.collector ?? '')} className="text-caption" />
                  <CopyButton value={String(wallet.config.collector ?? '')} label="Copy collector" />
                </span>
              </Property>
            )}
            {wallet.kind === 'memo' && (
              <Property label="Receiving address">
                <span className="flex items-start gap-1">
                  <AddressText value={String(wallet.config.address ?? '')} className="text-caption" />
                  <CopyButton value={String(wallet.config.address ?? '')} label="Copy address" />
                </span>
              </Property>
            )}
            {wallet.kind === 'lightning' && (
              <>
                <Property label="Node">{String(wallet.config.alias ?? '—')}</Property>
                <Property label="Implementation">{String(wallet.config.implementation ?? '').toUpperCase()}</Property>
                <Property label="URL">{String(wallet.config.url ?? '')}</Property>
              </>
            )}
            {wallet.kind === 'monero' && (
              <>
                <Property label="Primary address">
                  <AddressText value={String(wallet.config.primaryAddress ?? '')} compact className="text-caption" />
                </Property>
                <Property label="wallet-rpc">{String(wallet.config.url ?? '')}</Property>
                <Property label="Account">{String(wallet.config.accountIndex ?? 0)}</Property>
              </>
            )}
          </PropertyList>
        </Section>

        {!wallet.archived && (
          <Section title="Settings" size="md">
            <div className="flex flex-col gap-4 rounded-lg bg-white p-4 shadow-[0_0_0_1px_var(--border)]">
              <FormGrid>
                <Field label="Label" optional>
                  <Input value={label} onChange={event => setLabel(event.target.value)} placeholder={chain?.name} />
                </Field>
                <Field label="Confirmations required" hint={`Default ${defaultConfirmations ?? '—'} on this network. Higher is safer, lower is faster.`}>
                  <Input inputMode="numeric" value={confirmations} onChange={event => setConfirmations(event.target.value.replace(/\D/g, ''))} placeholder={String(defaultConfirmations ?? '')} />
                </Field>
              </FormGrid>
              <Field label="Accepted at checkout">
                <div className="flex flex-wrap gap-2">
                  {available.map(asset => {
                    const on = assets.includes(asset.code)
                    return (
                      <button
                        key={asset.code}
                        type="button"
                        onClick={() => setAssets(current => (on ? current.filter(code => code !== asset.code) : [...current, asset.code]))}
                        className={cn('inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-body font-semibold shadow-[0_0_0_1px_var(--border)] transition-colors', on ? 'bg-status-info-bg text-primary shadow-[0_0_0_1px_var(--primary)]' : 'bg-white text-secondary-text hover:text-ink')}
                        aria-pressed={on}
                      >
                        <AssetIcon symbol={asset.symbol} size={18} />
                        {asset.symbol}
                      </button>
                    )
                  })}
                </div>
              </Field>
              <div className="flex justify-end gap-2">
                <Button disabled={!dirty || !assets.length || update.isPending} onClick={() => update.mutate({ id, label, assets, confirmations: confirmations === '' ? null : Number(confirmations) })}>
                  {update.isPending && <Loader2 className="animate-spin" />}
                  Save changes
                </Button>
              </div>
            </div>
          </Section>
        )}

        {wallet.kind === 'smartsweep' && !wallet.archived && <SmartSweepPanel detail={detail.data} />}

        {['xpub', 'smartsweep', 'monero'].includes(wallet.kind) && (
          <Section title="Deposit addresses" size="md" description={wallet.kind === 'xpub' ? 'Check that these match the receive addresses shown in your wallet app.' : undefined}>
            {addresses.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-14">#</TableHead>
                    <TableHead>Address</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead className="text-right">Issued</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {addresses.map(address => (
                    <TableRow key={address.id}>
                      <TableCell className="tabular-nums text-secondary-text">{address.index}</TableCell>
                      <TableCell>
                        <span className="flex items-center gap-1">
                          <AddressText value={address.address} compact head={8} tail={6} className="text-caption" />
                          <CopyButton value={address.address} label="Copy address" />
                          {address.explorerUrl && (
                            <a href={address.explorerUrl} target="_blank" rel="noopener noreferrer" aria-label="Open in explorer" className="rounded p-1 text-subdued hover:bg-surface-hover hover:text-ink">
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={address.status === 'used' ? 'success' : address.status === 'reserved' ? 'info' : 'neutral'}>{address.sweptAt ? 'swept' : address.status}</Badge>
                      </TableCell>
                      <TableCell>
                        {address.invoiceId ? (
                          <Link href={`/dashboard/payments/${address.invoiceId}`} className="font-semibold text-primary">
                            View
                          </Link>
                        ) : (
                          <span className="text-subdued">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-secondary-text">{formatRelative(address.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-body text-subdued">Addresses are derived on demand, one per checkout.</p>
            )}
          </Section>
        )}
      </DetailLayout>
    </>
  )
}
