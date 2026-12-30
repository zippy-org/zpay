'use client'

import { Check, Loader2, Plus, Send, SendHorizonal, ShieldCheck, Wallet, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { toast } from 'sonner'
import { QrCode } from '@/components/checkout/QrCode'
import { injectedEthereum, sendWithInjectedWallet } from '@/components/checkout/wallet'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { CursorPager } from '@/components/shared/CursorPager'
import { AddressText, AssetIcon, CopyButton, ExplorerLink, symbolOf } from '@/components/shared/crypto'
import { Field, SimpleSelect } from '@/components/shared/form'
import { EmptyState, FilterChips, formatDateTime, fromUnix, InfoBanner, PageHeader, Property, PropertyList, StatusBadge } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCursorPages } from '@/lib/hooks'
import { api, type RouterOutputs } from '@/lib/trpc'

type Payout = RouterOutputs['treasury']['payouts']['data'][number]

const VIEWS = {
  pending: { label: 'Needs approval', status: 'pending' },
  approved: { label: 'To send', status: 'approved' },
  sent: { label: 'Sent', status: 'sent' },
  failed: { label: 'Failed', status: 'failed' },
  canceled: { label: 'Canceled', status: 'canceled' },
  all: { label: 'All', status: undefined },
} as const
type View = keyof typeof VIEWS

const NewPayoutDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const assets = api.wallets.paymentAssets.useQuery(undefined, { enabled: open })
  const [asset, setAsset] = useState('')
  const [amount, setAmount] = useState('')
  const [destination, setDestination] = useState('')
  const [memo, setMemo] = useState('')
  const [description, setDescription] = useState('')
  const selected = assets.data?.find(entry => entry.code === asset)
  const needsMemo = selected && ['xrp', 'stellar', 'ton'].includes(selected.family)
  const create = api.treasury.createPayout.useMutation({
    onSuccess: async () => {
      await utils.treasury.invalidate()
      toast.success('Payout created', { description: 'Approve it, then send it from your wallet.' })
      onOpenChange(false)
      setAmount('')
      setDestination('')
      setMemo('')
      setDescription('')
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>New payout</DialogTitle>
          <DialogDescription>Supplier, salary or treasury transfer. ZPay never holds your keys: you execute it from your wallet and record the transaction.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Crypto">
            <SimpleSelect value={asset} onChange={setAsset} placeholder="Choose a crypto" emptyLabel="Add a wallet first" options={(assets.data ?? []).map(entry => ({ value: entry.code, label: `${entry.symbol} · ${entry.chainName}` }))} />
          </Field>
          <Field label={`Amount${selected ? ` (${selected.symbol})` : ''}`}>
            <Input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value.replace(',', '.').replace(/[^0-9.]/g, ''))} placeholder="0.00" />
          </Field>
          <Field label="Destination address" hint="Double-check the first and last characters: address-poisoning scams copy them.">
            <Input className="font-ui-mono" value={destination} onChange={event => setDestination(event.target.value.trim())} placeholder={selected?.family === 'evm' ? '0x…' : selected?.family === 'tron' ? 'T…' : 'Address'} />
          </Field>
          {needsMemo && (
            <Field label={selected.family === 'xrp' ? 'Destination tag' : 'Memo'} optional hint="Required by most exchanges.">
              <Input value={memo} onChange={event => setMemo(event.target.value)} />
            </Field>
          )}
          <Field label="Description" optional>
            <Input value={description} onChange={event => setDescription(event.target.value)} placeholder="Invoice #123 from supplier" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!asset || !Number(amount) || !destination || create.isPending} onClick={() => create.mutate({ asset, amount, destination, memo: memo || undefined, description: description || undefined })}>
            {create.isPending && <Loader2 className="animate-spin" />}
            Create payout
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const PayoutSheet = ({ payout, onOpenChange }: { payout: Payout | null; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const confirm = useConfirm()
  const [txid, setTxid] = useState('')
  const [sending, setSending] = useState(false)
  const done = (message: string) => async () => {
    await utils.treasury.invalidate()
    toast.success(message)
  }
  const approve = api.treasury.approvePayout.useMutation({ onSuccess: done('Payout approved') })
  const markSent = api.treasury.markPayoutSent.useMutation({ onSuccess: async () => (await done('Payout recorded as sent')(), setTxid(''), onOpenChange(false)) })
  const markFailed = api.treasury.markPayoutFailed.useMutation({ onSuccess: done('Payout marked as failed') })
  const cancel = api.treasury.cancelPayout.useMutation({ onSuccess: async () => (await done('Payout canceled')(), onOpenChange(false)) })
  if (!payout) return <Sheet open={false} onOpenChange={onOpenChange} />
  const actionable = ['pending', 'approved'].includes(payout.status)
  const canBrowserSend = payout.wallet?.family === 'evm' && payout.wallet.evmChainId
  const sendFromBrowser = async () => {
    if (!payout.wallet) return
    if (!injectedEthereum()) return toast.error('No browser wallet detected', { description: 'Install MetaMask, Rabby or Coinbase Wallet, or scan the QR code with your phone.' })
    setSending(true)
    try {
      const hash = await sendWithInjectedWallet({ evmChainId: payout.wallet.evmChainId, native: payout.wallet.native, contract: payout.wallet.contract, to: payout.destination, amountAtomic: payout.amount_atomic })
      markSent.mutate({ id: payout.id, txid: hash })
    } catch (error) {
      toast.error('Transfer not sent', { description: error instanceof Error ? error.message : String(error) })
    } finally {
      setSending(false)
    }
  }
  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-[480px]">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <AssetIcon symbol={symbolOf(payout.asset)} chain={payout.chain} size={24} />
            {payout.amount} {payout.wallet?.symbol ?? symbolOf(payout.asset)}
          </SheetTitle>
          <SheetDescription>
            {payout.wallet?.chainName ?? payout.chain} · {payout.source === 'refund' ? 'Customer refund' : 'Manual payout'}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-5 flex flex-col gap-5">
          <StatusBadge kind="payout" status={payout.status} className="self-start" />
          {actionable && payout.payment_uri && (
            <div className="flex flex-col items-center gap-3 rounded-lg bg-surface-subdued p-4">
              <QrCode value={payout.payment_uri} size={180} />
              <p className="text-center text-caption text-secondary-text">Scan with your wallet app: amount and address are pre-filled.</p>
            </div>
          )}
          <PropertyList>
            <Property label="Amount">
              <span className="flex items-center gap-1 font-ui-mono">
                {payout.amount} {payout.wallet?.symbol}
                <CopyButton value={payout.amount} label="Copy amount" />
              </span>
            </Property>
            <Property label="Destination">
              <span className="flex items-start gap-1">
                <AddressText value={payout.destination} className="text-body" />
                <CopyButton value={payout.destination} label="Copy address" />
              </span>
            </Property>
            {payout.memo && (
              <Property label="Memo / tag">
                <span className="flex items-center gap-1 font-ui-mono">
                  {payout.memo}
                  <CopyButton value={payout.memo} label="Copy memo" />
                </span>
              </Property>
            )}
            {payout.description && <Property label="Description">{payout.description}</Property>}
            {payout.refund && (
              <Property label="Refund">
                <Link href={`/dashboard/refunds?focus=${payout.refund}`} className="font-semibold text-primary">
                  {payout.refund}
                </Link>
              </Property>
            )}
            {payout.txid && (
              <Property label="Transaction">
                <ExplorerLink href={payout.explorer_url}>
                  <span className="font-ui-mono">{payout.txid.slice(0, 10)}…{payout.txid.slice(-8)}</span>
                </ExplorerLink>
              </Property>
            )}
            {payout.error && <Property label="Error">{payout.error}</Property>}
            <Property label="Created">{formatDateTime(fromUnix(payout.created))}</Property>
            {payout.sent_at && <Property label="Sent">{formatDateTime(fromUnix(payout.sent_at))}</Property>}
          </PropertyList>

          {payout.status === 'pending' && (
            <InfoBanner tone="warning" icon={<ShieldCheck className="h-4 w-4" />}>
              Approval is a second pair of eyes: check the address with the recipient through another channel before sending.
            </InfoBanner>
          )}

          {actionable && (
            <div className="flex flex-col gap-3 border-t border-border pt-5">
              {payout.status === 'pending' && (
                <Button onClick={() => approve.mutate({ id: payout.id })} disabled={approve.isPending}>
                  {approve.isPending ? <Loader2 className="animate-spin" /> : <Check />} Approve payout
                </Button>
              )}
              {canBrowserSend && (
                <Button variant={payout.status === 'approved' ? 'default' : 'outline'} onClick={sendFromBrowser} disabled={sending || markSent.isPending}>
                  {sending ? <Loader2 className="animate-spin" /> : <Wallet />} Send with browser wallet
                </Button>
              )}
              <Field label="Already sent? Paste the transaction hash">
                <div className="flex gap-2">
                  <Input className="font-ui-mono" value={txid} onChange={event => setTxid(event.target.value.trim())} placeholder="0x… / tx id" />
                  <Button variant="outline" disabled={txid.length < 16 || markSent.isPending} onClick={() => markSent.mutate({ id: payout.id, txid })}>
                    <SendHorizonal /> Record
                  </Button>
                </div>
              </Field>
              <Button variant="ghost" className="self-start text-destructive" onClick={async () => (await confirm({ title: 'Cancel this payout?', description: payout.refund ? 'The linked refund is canceled too.' : undefined, confirmLabel: 'Cancel payout', destructive: true })) && cancel.mutate({ id: payout.id })}>
                <X /> Cancel payout
              </Button>
            </div>
          )}
          {payout.status === 'sent' && (
            <Button variant="ghost" className="self-start text-destructive" onClick={async () => (await confirm({ title: 'Mark as failed?', description: 'Use this when the transaction was dropped or reverted.', confirmLabel: 'Mark failed', destructive: true })) && markFailed.mutate({ id: payout.id, error: 'Marked as failed from the dashboard' })}>
              <X /> Mark as failed
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

const PayoutsContent = () => {
  const params = useSearchParams()
  const router = useRouter()
  const counts = api.treasury.payoutCounts.useQuery()
  const [view, setView] = useState<View>((params.get('view') as View) in VIEWS ? (params.get('view') as View) : 'all')
  const [creating, setCreating] = useState(false)
  const pages = useCursorPages(view)
  const list = api.treasury.payouts.useQuery({ status: VIEWS[view].status, cursor: pages.cursor }, { placeholderData: previous => previous })
  const focus = params.get('focus')
  const focused = api.treasury.payout.useQuery({ id: focus ?? '' }, { enabled: Boolean(focus) })
  const selected = focus ? (focused.data ?? list.data?.data.find(payout => payout.id === focus) ?? null) : null
  const open = (id: string | null) => router.replace(id ? `/dashboard/payouts?view=${view}&focus=${id}` : `/dashboard/payouts?view=${view}`, { scroll: false })
  const count = (key: View) => (counts.data ? (key === 'all' ? Object.values(counts.data).reduce((sum, value) => sum + value, 0) : (counts.data[VIEWS[key].status!] ?? 0)) : undefined)

  return (
    <>
      <PageHeader title="Payouts" description="Outgoing transfers: customer refunds and manual payouts, with approval and on-chain proof." actions={<Button onClick={() => setCreating(true)}><Plus /> New payout</Button>} />
      <FilterChips value={view} onChange={setView} options={(Object.keys(VIEWS) as View[]).map(key => ({ value: key, label: VIEWS[key].label, count: count(key) }))} className="mb-4" />
      {list.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !list.data?.data.length ? (
        <EmptyState icon={<Send />} title={view === 'all' ? 'No payouts yet' : 'Nothing here'} description="Refunds claimed by customers show up here, ready to approve and send." action={view === 'all' ? <Button onClick={() => setCreating(true)}><Plus /> Create a payout</Button> : undefined} />
      ) : (
        <>
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Destination</TableHead>
                <TableHead>Source</TableHead>
                <TableHead className="text-right">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.data.map(payout => (
                <TableRow key={payout.id} className="cursor-pointer" onClick={() => open(payout.id)}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <AssetIcon symbol={symbolOf(payout.asset)} chain={payout.chain} size={22} />
                      <span className="font-semibold tabular-nums text-ink">
                        {payout.amount} {payout.wallet?.symbol}
                      </span>
                      <span className="text-caption text-subdued">{payout.wallet?.chainName}</span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <StatusBadge kind="payout" status={payout.status} />
                  </TableCell>
                  <TableCell>
                    <AddressText value={payout.destination} head={6} tail={4} compact className="text-caption" />
                  </TableCell>
                  <TableCell className="text-copy">{payout.source === 'refund' ? 'Refund' : (payout.description ?? 'Manual')}</TableCell>
                  <TableCell className="text-right text-secondary-text">{formatDateTime(fromUnix(payout.created))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <CursorPager page={pages.page} hasMore={list.data.hasMore} onPrevious={pages.previous} onNext={() => pages.next(list.data?.nextCursor)} count={list.data.data.length} />
        </>
      )}
      <NewPayoutDialog open={creating} onOpenChange={setCreating} />
      <PayoutSheet payout={selected} onOpenChange={value => !value && open(null)} />
    </>
  )
}

export default function PayoutsPage() {
  return (
    <Suspense>
      <PayoutsContent />
    </Suspense>
  )
}
