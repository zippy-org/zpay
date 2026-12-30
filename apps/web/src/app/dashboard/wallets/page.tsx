'use client'

import { Coins, Plus, Trash2, Wallet } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { WALLET_KINDS } from '@/components/features/wallets/labels'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { AddressText, AssetIcon, CHAIN_COLORS, symbolOf } from '@/components/shared/crypto'
import { Field, FormGrid, SimpleSelect } from '@/components/shared/form'
import { EmptyState, InfoBanner, PageHeader, Section } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/trpc'

const CustomTokenDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const registry = api.wallets.registry.useQuery()
  const [chain, setChain] = useState('')
  const [contract, setContract] = useState('')
  const [symbol, setSymbol] = useState('')
  const [name, setName] = useState('')
  const [decimals, setDecimals] = useState('18')
  const add = api.wallets.addCustomToken.useMutation({
    onSuccess: async () => {
      await utils.wallets.invalidate()
      toast.success(`${symbol} added`, { description: 'Enable it on a wallet of the same chain to accept it.' })
      onOpenChange(false)
      setContract('')
      setSymbol('')
      setName('')
    },
  })
  const chains = (registry.data?.chains ?? []).filter(entry => ['evm', 'tron', 'solana', 'ton'].includes(entry.family))
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Add a custom token</DialogTitle>
          <DialogDescription>Accept any ERC-20, TRC-20, SPL or Jetton token. Rates come from your manual rates if no market price exists.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Chain">
            <SimpleSelect value={chain} onChange={setChain} placeholder="Choose a chain" options={chains.map(entry => ({ value: entry.id, label: entry.name }))} />
          </Field>
          <Field label="Contract address">
            <Input className="font-ui-mono" value={contract} onChange={event => setContract(event.target.value.trim())} placeholder="0x…" />
          </Field>
          <FormGrid>
            <Field label="Symbol">
              <Input value={symbol} onChange={event => setSymbol(event.target.value.toUpperCase().replace(/[^A-Z0-9.]/g, ''))} placeholder="EURC" />
            </Field>
            <Field label="Decimals">
              <Input inputMode="numeric" value={decimals} onChange={event => setDecimals(event.target.value.replace(/\D/g, ''))} />
            </Field>
          </FormGrid>
          <Field label="Name">
            <Input value={name} onChange={event => setName(event.target.value)} placeholder="Euro Coin" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!chain || !contract || !symbol || !name || add.isPending} onClick={() => add.mutate({ chain, contract, symbol, name, decimals: Number(decimals) })}>
            Add token
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function WalletsPage() {
  const { livemode } = useDashboard()
  const confirm = useConfirm()
  const utils = api.useUtils()
  const wallets = api.wallets.list.useQuery()
  const registry = api.wallets.registry.useQuery()
  const tokens = api.wallets.customTokens.useQuery()
  const [tokenOpen, setTokenOpen] = useState(false)
  const update = api.wallets.update.useMutation({ onSuccess: () => utils.wallets.invalidate() })
  const removeToken = api.wallets.removeCustomToken.useMutation({ onSuccess: async () => (await utils.wallets.invalidate(), toast.success('Token removed')) })
  const chainName = (id: string) => registry.data?.chains.find(chain => chain.id === id)?.name ?? id

  return (
    <>
      <PageHeader title="Wallets" description="Where payments land. ZPay only needs public information: your keys never leave your wallet." actions={<Button asChild><Link href="/dashboard/wallets/new"><Plus /> Add wallet</Link></Button>} />
      {!livemode && (
        <InfoBanner tone="info" className="mb-4">
          You are viewing <strong>test wallets</strong> (testnets). Live wallets are configured separately once you switch off test mode.
        </InfoBanner>
      )}
      {wallets.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !wallets.data?.length ? (
        <EmptyState icon={<Wallet />} title="No wallet yet" description="Connect a wallet to start accepting crypto. It takes a minute and no private key." action={<Button asChild><Link href="/dashboard/wallets/new"><Plus /> Add your first wallet</Link></Button>} />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {wallets.data.map(wallet => {
            const summary = wallet.kind === 'xpub' ? (wallet.config.xpub as string | undefined) : wallet.kind === 'smartsweep' ? (wallet.config.collector as string | undefined) : wallet.kind === 'memo' ? (wallet.config.address as string | undefined) : wallet.kind === 'monero' ? (wallet.config.primaryAddress as string | undefined) : (wallet.config.alias as string | undefined)
            return (
              <Link key={wallet.id} href={`/dashboard/wallets/${wallet.id}`} className="group flex flex-col gap-3 rounded-lg bg-white p-4 shadow-[0_0_0_1px_var(--border)] transition-shadow hover:shadow-[0_0_0_1px_var(--input),0_2px_6px_rgba(0,0,0,0.05)]">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white" style={{ background: CHAIN_COLORS[wallet.chain] ?? '#64748b' }}>
                      <Wallet className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-body font-semibold text-ink">{wallet.label || chainName(wallet.chain)}</div>
                      <div className="text-caption text-subdued">
                        {chainName(wallet.chain)} · {WALLET_KINDS[wallet.kind]?.label ?? wallet.kind}
                      </div>
                    </div>
                  </div>
                  <span onClick={event => event.preventDefault()}>
                    <Switch checked={wallet.enabled} onCheckedChange={enabled => update.mutate({ id: wallet.id, enabled }, { onSuccess: () => toast.success(enabled ? 'Wallet enabled' : 'Wallet paused: its assets are hidden at checkout') })} aria-label="Accept payments" />
                  </span>
                </div>
                {summary && <AddressText value={summary} compact head={8} tail={6} className="text-caption" />}
                <div className="flex flex-wrap gap-1.5">
                  {wallet.assets.map(code => (
                    <span key={code} className="inline-flex items-center gap-1 rounded-full bg-surface-subdued py-0.5 pl-0.5 pr-2 text-caption font-semibold text-copy">
                      <AssetIcon symbol={symbolOf(code)} size={16} />
                      {symbolOf(code)}
                    </span>
                  ))}
                </div>
                <div className="mt-auto flex items-center justify-between border-t border-border pt-3 text-caption text-secondary-text">
                  <span>{wallet.next_index} addresses used</span>
                  {!wallet.enabled && <Badge variant="neutral">Paused</Badge>}
                </div>
              </Link>
            )
          })}
        </div>
      )}

      <Section title="Custom tokens" size="md" className="mt-10" actions={<Button variant="outline" size="sm" onClick={() => setTokenOpen(true)}><Coins /> Add token</Button>}>
        {tokens.data?.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Token</TableHead>
                <TableHead>Chain</TableHead>
                <TableHead>Contract</TableHead>
                <TableHead className="text-right">Decimals</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {tokens.data.map(token => (
                <TableRow key={token.id}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <AssetIcon symbol={token.symbol} size={20} />
                      <span className="font-semibold text-ink">{token.symbol}</span>
                      <span className="text-subdued">{token.name}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-copy">{chainName(token.chain)}</TableCell>
                  <TableCell>
                    <AddressText value={token.contract} compact className="text-caption" />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{token.decimals}</TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon-sm" aria-label="Remove token" onClick={async () => (await confirm({ title: `Remove ${token.symbol}?`, description: 'Customers can no longer pay with it. Past payments are kept.', confirmLabel: 'Remove', destructive: true })) && removeToken.mutate({ id: token.id })}>
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-body text-subdued">53 coins and stablecoins are built in. Add any other token by contract address.</p>
        )}
      </Section>
      <CustomTokenDialog open={tokenOpen} onOpenChange={setTokenOpen} />
    </>
  )
}
