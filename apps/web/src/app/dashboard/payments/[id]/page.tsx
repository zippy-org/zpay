'use client'

import { AlertTriangle, Ban, CheckCircle2, ChevronDown, Copy, ExternalLink, FlaskConical, Loader2, Mail, MoreHorizontal, ShieldAlert, Undo2 } from 'lucide-react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmationBar } from '@/components/features/payments/ConfirmationBar'
import { MarkDialog } from '@/components/features/payments/MarkDialog'
import { RefundDialog } from '@/components/features/payments/RefundDialog'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { AddressText, AssetIcon, CopyButton, ExplorerLink, symbolOf } from '@/components/shared/crypto'
import { CopyableId, DetailLayout, EmptyState, formatDateTime, formatMoney, formatRelative, InfoBanner, InvoiceStatus, Money, PageHeader, Property, PropertyList, PropertyRow, Section, StatusBadge, Timeline } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { eventLabel } from '@/lib/events'
import { api } from '@/lib/trpc'


const unixDate = (value: number | null | undefined) => (value ? new Date(value * 1000) : null)

export default function PaymentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { livemode } = useDashboard()
  const utils = api.useUtils()
  const detail = api.payments.get.useQuery({ id }, { refetchInterval: query => (['open', 'processing'].includes(query.state.data?.invoice.status ?? '') ? 5_000 : 30_000) })
  const [refundOpen, setRefundOpen] = useState(false)
  const [markOpen, setMarkOpen] = useState(false)
  const refresh = () => utils.payments.get.invalidate({ id })
  const simulate = api.payments.simulate.useMutation({ onSuccess: () => (toast.success('Simulated payment broadcast'), refresh()) })
  const confirmSimulated = api.payments.confirmSimulated.useMutation({ onSuccess: () => (toast.success('Simulated payments confirmed'), refresh()) })
  const cancel = api.payments.cancel.useMutation({ onSuccess: () => (toast.success('Invoice canceled'), refresh()) })
  const sendEmail = api.payments.sendEmail.useMutation({ onSuccess: result => toast.success('Payment request emailed', { description: `Sent to ${result.customer_email}.` }) })
  const acceptHeld = api.payments.acceptHeld.useMutation({ onSuccess: () => (toast.success('Payment accepted'), refresh()) })

  if (detail.isLoading) return <div className="flex flex-col gap-3"><Skeleton className="h-10 w-72" /><Skeleton className="h-40 w-full" /></div>
  if (!detail.data) return <EmptyState title="Payment not found" action={<Link href="/dashboard/payments" className="font-semibold text-primary">Back to payments</Link>} />

  const { invoice, events, refunds, refundable, customer, subscription } = detail.data
  const currency = invoice.currency
  const payments = invoice.payments ?? []
  const held = payments.filter(payment => payment.status === 'held')
  const pending = payments.filter(payment => payment.status === 'pending')
  const options = invoice.payment_options ?? []
  const canRefund = Number(refundable) > 0
  const mainAsset = [...payments].sort((a, b) => Number(b.amount_fiat) - Number(a.amount_fiat))[0]?.asset

  return (
    <>
      <PageHeader
        breadcrumb={{ label: 'Payments', href: '/dashboard/payments' }}
        title={<Money amount={invoice.amount} currency={currency} className="text-display" />}
        titleAdornment={<InvoiceStatus status={invoice.status} exception={invoice.exception} />}
        description={`${invoice.description ?? 'Payment request'} · ${invoice.number}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={invoice.hosted_url} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Checkout page
              </a>
            </Button>
            <Button variant="outline" onClick={async () => (await navigator.clipboard.writeText(invoice.hosted_url), toast.success('Payment link copied'))}>
              <Copy /> Copy link
            </Button>
            {canRefund && (
              <Button variant="outline" onClick={() => setRefundOpen(true)}>
                <Undo2 /> Refund
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[240px]">
                {!livemode && (
                  <>
                    <DropdownMenuLabel>Test mode</DropdownMenuLabel>
                    <DropdownMenuItem disabled={!['open', 'expired'].includes(invoice.status)} onSelect={() => simulate.mutate({ id, mode: 'exact' })}>
                      <FlaskConical className="text-subdued" /> Simulate full payment
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={!['open', 'expired'].includes(invoice.status)} onSelect={() => simulate.mutate({ id, mode: 'partial' })}>
                      <FlaskConical className="text-subdued" /> Simulate partial payment
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={!['open', 'expired', 'processing'].includes(invoice.status)} onSelect={() => simulate.mutate({ id, mode: 'over' })}>
                      <FlaskConical className="text-subdued" /> Simulate overpayment
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={!pending.length} onSelect={() => confirmSimulated.mutate({ id })}>
                      <CheckCircle2 className="text-subdued" /> Confirm simulated payments
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem disabled={invoice.status !== 'open' || !invoice.customer_email} onSelect={() => sendEmail.mutate({ id })}>
                  <Mail className="text-subdued" /> {invoice.customer_email ? `Email to ${invoice.customer_email}` : 'Email (add a customer email first)'}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setMarkOpen(true)}>
                  <ShieldAlert className="text-subdued" /> Change status manually
                </DropdownMenuItem>
                <DropdownMenuItem disabled={invoice.status !== 'open' || Number(invoice.amount_paid) > 0} onSelect={() => cancel.mutate({ id })} className="text-destructive">
                  <Ban /> Cancel invoice
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {invoice.exception === 'underpaid' && (
        <InfoBanner tone="warning" icon={<AlertTriangle />}>
          Partial payment: {formatMoney(invoice.amount_paid, currency)} received, {formatMoney(invoice.amount_remaining, currency)} remaining. The customer can complete it on the same checkout page{invoice.status === 'expired' ? ' during the monitoring window' : ''}.
        </InfoBanner>
      )}
      {invoice.exception === 'overpaid' && (
        <InfoBanner tone="warning" icon={<AlertTriangle />}>
          Overpaid by {formatMoney(Number(invoice.amount_paid) - Number(invoice.amount), currency)}. Per your settings the excess is credited to the customer balance or refunded automatically.
        </InfoBanner>
      )}
      {invoice.exception === 'paid_late' && <InfoBanner tone="warning" icon={<AlertTriangle />}>This invoice was paid after it expired, at the rate locked when the customer started paying.</InfoBanner>}
      {invoice.exception === 'marked' && <InfoBanner tone="neutral">Status changed manually: {invoice.marked_reason}</InfoBanner>}
      {held.map(payment => (
        <InfoBanner key={payment.id} tone="danger" icon={<ShieldAlert />} action={<Button size="sm" onClick={() => acceptHeld.mutate({ paymentId: payment.id })} disabled={acceptHeld.isPending}>Accept payment</Button>}>
          {payment.amount} {symbolOf(payment.asset)} arrived on {payment.chain} instead of the quoted network. The funds are recoverable with the same key / SmartSweep factory on that chain. Accept it to count it toward this invoice, or refund it.
        </InfoBanner>
      ))}

      <DetailLayout
        aside={
          <PropertyList>
            <Property label="Invoice ID">
              <CopyableId value={invoice.id} />
            </Property>
            <Property label="Number">{invoice.number}</Property>
            <Property label="Created">{formatDateTime(unixDate(invoice.created))}</Property>
            <Property label="Expires">{formatDateTime(unixDate(invoice.expires_at))}</Property>
            <Property label="Monitored until">{formatDateTime(unixDate(invoice.monitoring_until))}</Property>
            {invoice.paid_at && <Property label="Paid">{formatDateTime(unixDate(invoice.paid_at))}</Property>}
            <Property label="Underpayment tolerance">{(invoice.payment_tolerance_bps / 100).toFixed(2)}%</Property>
            <Property label="Mode">{invoice.livemode ? 'Live' : 'Test'}</Property>
            <Property label="Hosted page">
              <span className="flex items-center gap-1">
                <a href={invoice.hosted_url} target="_blank" rel="noopener noreferrer" className="truncate text-primary">
                  {invoice.hosted_url.replace(/^https?:\/\//, '')}
                </a>
                <CopyButton value={invoice.hosted_url} />
              </span>
            </Property>
            {Object.keys(invoice.metadata ?? {}).length > 0 && (
              <Property label="Metadata">
                <div className="flex flex-col gap-0.5 font-ui-mono text-caption">
                  {Object.entries(invoice.metadata as Record<string, string>).map(([key, value]) => (
                    <span key={key}>
                      <span className="text-subdued">{key}:</span> {value}
                    </span>
                  ))}
                </div>
              </Property>
            )}
          </PropertyList>
        }
      >
        <Section title="Summary" size="md">
          <dl className="divide-y divide-border border-y border-border">
            <PropertyRow label="Amount due">
              <Money amount={invoice.amount} currency={currency} />
            </PropertyRow>
            <PropertyRow label="Received">
              <Money amount={invoice.amount_paid} currency={currency} /> <span className="text-subdued">({formatMoney(invoice.amount_confirmed, currency)} confirmed)</span>
            </PropertyRow>
            {Number(invoice.amount_from_balance) > 0 && (
              <PropertyRow label="Paid from balance">
                <Money amount={invoice.amount_from_balance} currency={currency} />
              </PropertyRow>
            )}
            {Number(invoice.amount_remaining) > 0 && invoice.status !== 'paid' && (
              <PropertyRow label="Remaining">
                <Money amount={invoice.amount_remaining} currency={currency} />
              </PropertyRow>
            )}
            <PropertyRow label="Customer">
              {customer ? (
                <Link href={`/dashboard/customers/${customer.id}`} className="font-semibold text-primary">
                  {customer.name || customer.email}
                </Link>
              ) : (
                (invoice.customer_email ?? '—')
              )}
            </PropertyRow>
            {invoice.order_id && <PropertyRow label="Order reference">{invoice.order_id}</PropertyRow>}
            {subscription && (
              <PropertyRow label="Subscription">
                <Link href={`/dashboard/subscriptions/${subscription.id}`} className="font-semibold text-primary">
                  {subscription.id}
                </Link>{' '}
                <StatusBadge kind="subscription" status={subscription.status} />
              </PropertyRow>
            )}
            <PropertyRow label="Processing fee">
              <span className="font-semibold text-status-success-fg">0.00 {currency}</span> <span className="text-subdued">— self-hosted, non-custodial</span>
            </PropertyRow>
          </dl>
        </Section>

        {Array.isArray(invoice.line_items) && (invoice.line_items as Array<{ name: string; quantity: number; amount: string; unitAmount: string }>).length > 0 && (
          <Section title="Items" size="md">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit price</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(invoice.line_items as Array<{ name: string; quantity: number; amount: string; unitAmount: string }>).map((item, index) => (
                  <TableRow key={index}>
                    <TableCell className="font-medium">{item.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(item.unitAmount, currency)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(item.amount, currency)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Section>
        )}

        <Section title="On-chain payments" size="md" description={payments.length ? undefined : 'Nothing received yet. Transactions appear here seconds after they are broadcast.'}>
          {payments.length > 0 && (
            <Table className="min-w-[720px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Confirmations</TableHead>
                  <TableHead>Transaction</TableHead>
                  <TableHead className="text-right">Detected</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map(payment => (
                  <TableRow key={payment.id}>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        <AssetIcon symbol={symbolOf(payment.asset)} chain={payment.chain} size={24} />
                        <span>
                          <span className="block font-semibold tabular-nums text-ink">
                            {payment.amount} {symbolOf(payment.asset)}
                          </span>
                          <span className="block text-caption text-subdued">≈ {formatMoney(payment.amount_fiat, currency)}</span>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell>
                      <StatusBadge kind="payment" status={payment.status} />
                      {payment.simulated && <span className="ml-1 text-2xs font-semibold uppercase text-[#c84801]">simulated</span>}
                    </TableCell>
                    <TableCell>
                      <ConfirmationBar confirmations={payment.confirmations} required={payment.required_confirmations} />
                    </TableCell>
                    <TableCell className="max-w-[260px]">
                      <ExplorerLink href={payment.explorer_url}>
                        <span className="truncate font-ui-mono text-caption">{payment.txid.length > 24 ? `${payment.txid.slice(0, 12)}…${payment.txid.slice(-8)}` : payment.txid}</span>
                      </ExplorerLink>
                      {payment.from && <div className="truncate text-caption text-subdued">from {payment.from.slice(0, 10)}…</div>}
                    </TableCell>
                    <TableCell className="text-right text-secondary-text">{formatRelative(payment.detected_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>

        <Section title="Payment addresses" size="md" description="Quotes the customer opened. Each address is unique to this invoice (or carries a unique reference).">
          {options.length === 0 ? (
            <div className="rounded-md bg-surface-subdued px-4 py-6 text-center text-body text-subdued">The customer hasn't chosen a crypto yet.</div>
          ) : (
            <div className="flex flex-col gap-2">
              {options.map(option => (
                <details key={option.id} className="group rounded-lg bg-white shadow-[0_0_0_1px_var(--border)]" open={option.active && options.filter(entry => entry.active).length === 1}>
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-3">
                    <AssetIcon symbol={symbolOf(option.asset)} chain={option.chain} size={26} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-semibold text-ink">
                        {option.amount} {symbolOf(option.asset)} <span className="font-normal text-subdued">on {option.chain}</span>
                      </span>
                      <span className="block truncate text-caption text-subdued">
                        {option.active ? `Rate locked until ${formatDateTime(unixDate(option.expires_at))}` : 'Superseded quote'} · 1 {symbolOf(option.asset)} = {formatMoney(option.rate, currency)}
                      </span>
                    </span>
                    {option.active && <StatusBadge kind="session" status="open" />}
                    <ChevronDown className="h-4 w-4 text-subdued transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="flex flex-col gap-2 border-t border-border px-3.5 py-3 text-body">
                    <div className="flex items-start justify-between gap-2">
                      <AddressText value={option.address} />
                      <CopyButton value={option.address} />
                    </div>
                    {option.memo && (
                      <div className="flex items-center gap-2">
                        <span className="text-subdued">{option.chain === 'xrp' ? 'Destination tag' : option.chain === 'solana' ? 'Solana Pay reference' : 'Memo / comment'}</span>
                        <span className="font-ui-mono">{option.memo}</span>
                        <CopyButton value={option.memo} />
                      </div>
                    )}
                    <div className="truncate font-ui-mono text-caption text-subdued">{option.payment_uri}</div>
                  </div>
                </details>
              ))}
            </div>
          )}
        </Section>

        {refunds.length > 0 && (
          <Section title="Refunds" size="md" actions={<Link href="/dashboard/refunds" className="text-body font-semibold text-primary">All refunds</Link>}>
            <Table>
              <TableBody>
                {refunds.map(refund => (
                  <TableRow key={refund.id}>
                    <TableCell className="font-semibold">
                      <Money amount={refund.amount} currency={refund.currency} />
                    </TableCell>
                    <TableCell>
                      <StatusBadge kind="refund" status={refund.status} />
                    </TableCell>
                    <TableCell className="text-copy">{refund.asset === 'BALANCE' ? 'Store credit' : refund.asset.replace(/_/g, ' · ')}</TableCell>
                    <TableCell className="text-right">
                      {refund.claim_url ? <CopyButton value={refund.claim_url} label="Copy claim link" /> : <span className="text-secondary-text">{formatRelative(refund.created)}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Section>
        )}

        <Section title="Activity" size="md" actions={<Link href={`/dashboard/developers/events?object=${invoice.id}`} className="text-body font-semibold text-primary">Events & webhooks</Link>}>
          {events.length ? (
            <Timeline items={events.map((event, index) => ({ id: event.id, title: eventLabel(event.type), description: <span className="font-ui-mono text-caption text-subdued">{event.type}</span>, timestamp: formatDateTime(unixDate(event.created)), tone: index === 0 ? 'accent' : event.type.endsWith('paid') ? 'success' : event.type.endsWith('invalid') ? 'danger' : 'neutral' }))} />
          ) : (
            <div className="text-body text-subdued">No activity yet.</div>
          )}
        </Section>
      </DetailLayout>

      <RefundDialog open={refundOpen} onOpenChange={setRefundOpen} invoiceId={invoice.id} refundable={refundable} currency={currency} hasCustomer={Boolean(invoice.customer)} defaultAsset={mainAsset} />
      <MarkDialog open={markOpen} onOpenChange={setMarkOpen} invoiceId={invoice.id} />
      {(simulate.isPending || confirmSimulated.isPending) && (
        <div className="fixed bottom-14 right-6 z-50 flex items-center gap-2 rounded-md bg-ink px-3 py-2 text-body text-white shadow-lg">
          <Loader2 className="h-4 w-4 animate-spin" /> Simulating…
        </div>
      )}
    </>
  )
}
