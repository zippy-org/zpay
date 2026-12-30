'use client'

import { Copy, MoreHorizontal, Send, Undo2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { CursorPager } from '@/components/shared/CursorPager'
import { AddressText, AssetIcon, symbolOf } from '@/components/shared/crypto'
import { EmptyState, FilterChips, formatDate, formatDateTime, fromUnix, InfoBanner, Money, PageHeader, StatusBadge } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCursorPages } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { api } from '@/lib/trpc'

const VIEWS = {
  all: { label: 'All', status: undefined },
  pending_claim: { label: 'Waiting for customer', status: 'pending_claim' },
  claimed: { label: 'Ready to send', status: 'claimed' },
  approved: { label: 'Approved', status: 'approved' },
  sent: { label: 'Refunded', status: 'sent' },
  canceled: { label: 'Canceled', status: 'canceled' },
} as const
type View = keyof typeof VIEWS

const REASONS: Record<string, string> = { requested_by_customer: 'Requested by customer', duplicate: 'Duplicate', fraudulent: 'Fraudulent', overpayment: 'Overpayment' }

const RefundsContent = () => {
  const router = useRouter()
  const params = useSearchParams()
  const confirm = useConfirm()
  const utils = api.useUtils()
  const [view, setView] = useState<View>('all')
  const pages = useCursorPages(view)
  const list = api.treasury.refunds.useQuery({ status: VIEWS[view].status, cursor: pages.cursor }, { placeholderData: previous => previous })
  const counts = api.treasury.refundCounts.useQuery()
  const cancel = api.treasury.cancelRefund.useMutation({ onSuccess: async () => (await utils.treasury.invalidate(), toast.success('Refund canceled')) })
  const focus = params.get('focus')
  const count = (key: View) => (counts.data ? (key === 'all' ? Object.values(counts.data).reduce((sum, value) => sum + value, 0) : (counts.data[VIEWS[key].status!] ?? 0)) : undefined)
  const toSend = counts.data?.claimed ?? 0

  return (
    <>
      <PageHeader title="Refunds" description="Crypto refunds are claimed by the customer: they pick a crypto and an address, then you send the payout." />
      {toSend > 0 && (
        <InfoBanner tone="warning" className="mb-4" action={<Button variant="outline" size="sm" asChild><Link href="/dashboard/payouts?view=pending">Review payouts</Link></Button>}>
          <strong>{toSend} refund{toSend > 1 ? 's' : ''} claimed</strong> by customers and waiting to be sent.
        </InfoBanner>
      )}
      <FilterChips value={view} onChange={setView} options={(Object.keys(VIEWS) as View[]).map(key => ({ value: key, label: VIEWS[key].label, count: count(key) }))} className="mb-4" />
      {list.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !list.data?.data.length ? (
        <EmptyState icon={<Undo2 />} title={view === 'all' ? 'No refunds yet' : 'Nothing here'} description="Refund a payment from its detail page: the customer receives a secure link to claim it." action={view === 'all' ? <Button variant="outline" asChild><Link href="/dashboard/payments?view=paid">Go to paid payments</Link></Button> : undefined} />
      ) : (
        <>
          <Table className="min-w-[820px]">
            <TableHeader>
              <TableRow>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Paid back with</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead className="text-right">Created</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.data.map(refund => (
                <TableRow key={refund.id} className={cn('cursor-pointer', focus === refund.id && 'bg-status-info-bg/40')} onClick={() => router.push(`/dashboard/payments/${refund.invoice}`)}>
                  <TableCell>
                    <span className="block font-semibold text-ink">
                      <Money amount={refund.amount} currency={refund.currency} />
                    </span>
                    <span className="block text-caption text-subdued">{REASONS[refund.reason] ?? refund.reason.replace(/_/g, ' ')}</span>
                  </TableCell>
                  <TableCell>
                    <StatusBadge kind="refund" status={refund.status} />
                    {refund.status === 'pending_claim' && refund.expires_at && <span className="mt-0.5 block text-caption text-subdued">Link expires {formatDate(fromUnix(refund.expires_at))}</span>}
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate text-copy">{refund.customer_email ?? '—'}</TableCell>
                  <TableCell>
                    {refund.destination_address && refund.asset ? (
                      <span className="flex items-center gap-1.5">
                        <AssetIcon symbol={symbolOf(refund.asset)} size={18} />
                        <AddressText value={refund.destination_address} head={5} tail={4} compact className="text-caption" />
                      </span>
                    ) : (
                      <span className="text-subdued">Not claimed yet</span>
                    )}
                  </TableCell>
                  <TableCell className="font-ui-mono text-caption text-secondary-text">{refund.invoice_number}</TableCell>
                  <TableCell className="text-right text-secondary-text">{formatDateTime(fromUnix(refund.created))}</TableCell>
                  <TableCell onClick={event => event.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label="Refund actions">
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {refund.claim_url && (
                          <DropdownMenuItem onSelect={async () => (await navigator.clipboard.writeText(refund.claim_url!), toast.success('Claim link copied', { description: 'Send it to the customer if the email did not arrive.' }))}>
                            <Copy /> Copy claim link
                          </DropdownMenuItem>
                        )}
                        {refund.payout && (
                          <DropdownMenuItem onSelect={() => router.push(`/dashboard/payouts?view=all&focus=${refund.payout}`)}>
                            <Send /> Open payout
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => router.push(`/dashboard/payments/${refund.invoice}`)}>
                          <Undo2 /> View payment
                        </DropdownMenuItem>
                        {['pending_claim', 'claimed'].includes(refund.status) && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive" onSelect={async () => (await confirm({ title: 'Cancel this refund?', description: 'The claim link stops working and the amount becomes refundable again.', confirmLabel: 'Cancel refund', destructive: true })) && cancel.mutate({ id: refund.id })}>
                              <X /> Cancel refund
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <CursorPager page={pages.page} hasMore={list.data.hasMore} onPrevious={pages.previous} onNext={() => pages.next(list.data?.nextCursor)} count={list.data.data.length} />
        </>
      )}
    </>
  )
}

export default function RefundsPage() {
  return (
    <Suspense>
      <RefundsContent />
    </Suspense>
  )
}
