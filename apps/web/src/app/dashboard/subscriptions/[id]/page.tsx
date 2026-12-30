'use client'

import { ArrowRightLeft, Ban, Copy, ExternalLink, Loader2, MoreHorizontal, Pause, Play } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { ChoiceCard, Field, SimpleSelect } from '@/components/shared/form'
import { CopyableId, DetailLayout, EmptyState, formatDate, formatDateTime, formatMoney, fromUnix, InfoBanner, InvoiceStatus, Money, PageHeader, Property, PropertyList, Section, StatusBadge, Timeline } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { eventLabel, eventTone } from '@/lib/events'
import { intervalLabel, priceLabel } from '@/lib/pricing'
import { api, type RouterOutputs } from '@/lib/trpc'

type Subscription = RouterOutputs['subscriptions']['get']['subscription']

const CancelDialog = ({ subscription, open, onOpenChange }: { subscription: Subscription; open: boolean; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const canWait = ['active', 'trialing'].includes(subscription.status)
  const [when, setWhen] = useState<'period_end' | 'now'>(canWait ? 'period_end' : 'now')
  const [reason, setReason] = useState('')
  const cancel = api.subscriptions.cancel.useMutation({
    onSuccess: async () => {
      await utils.subscriptions.invalidate()
      toast.success(when === 'now' ? 'Subscription canceled' : 'Cancellation scheduled')
      onOpenChange(false)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Cancel subscription</DialogTitle>
          <DialogDescription>The customer is notified by email and a subscription.canceled webhook is sent.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {canWait && <ChoiceCard selected={when === 'period_end'} onSelect={() => setWhen('period_end')} title={`At the end of the period (${formatDate(fromUnix(subscription.current_period_end))})`} description="The customer keeps access until then. You can resume before that date." />}
          <ChoiceCard selected={when === 'now'} onSelect={() => setWhen('now')} title="Immediately" description="Access ends now and any open renewal invoice is canceled. No automatic refund." />
          <Field label="Reason" optional>
            <Textarea rows={2} value={reason} onChange={event => setReason(event.target.value)} placeholder="Customer request" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep subscription
          </Button>
          <Button variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate({ id: subscription.id, atPeriodEnd: when === 'period_end', reason: reason || undefined })}>
            {cancel.isPending && <Loader2 className="animate-spin" />}
            Cancel subscription
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const ChangePlanDialog = ({ subscription, open, onOpenChange }: { subscription: Subscription; open: boolean; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const prices = api.catalog.prices.useQuery({ active: true, type: 'recurring' }, { enabled: open })
  const [priceId, setPriceId] = useState('')
  const [quantity, setQuantity] = useState(String(subscription.quantity))
  const [prorate, setProrate] = useState(true)
  const change = api.subscriptions.changePrice.useMutation({
    onSuccess: async () => {
      await utils.subscriptions.invalidate()
      toast.success('Plan changed', { description: subscription.status === 'trialing' ? 'The new price applies when the trial ends.' : 'An invoice for the new period was sent to the customer.' })
      onOpenChange(false)
    },
  })
  const options = (prices.data ?? []).filter(price => price.currency === subscription.currency && price.id !== subscription.price)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Change plan</DialogTitle>
          <DialogDescription>The new period starts today. Unused time on the current plan is credited to the customer balance.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="New price">
            <SimpleSelect value={priceId} onChange={setPriceId} placeholder={options.length ? 'Choose a recurring price' : `No other ${subscription.currency} recurring price`} options={options.map(price => ({ value: price.id, label: `${price.product_name} · ${priceLabel(price)}` }))} />
          </Field>
          <Field label="Quantity">
            <Input inputMode="numeric" value={quantity} onChange={event => setQuantity(event.target.value.replace(/\D/g, ''))} />
          </Field>
          {subscription.status === 'active' && (
            <label className="flex items-center gap-2 text-body text-ink">
              <Switch checked={prorate} onCheckedChange={setProrate} /> Credit unused time (proration)
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!priceId || !Number(quantity) || change.isPending} onClick={() => change.mutate({ id: subscription.id, priceId, quantity: Number(quantity), prorate })}>
            {change.isPending && <Loader2 className="animate-spin" />}
            Change plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function SubscriptionPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const utils = api.useUtils()
  const detail = api.subscriptions.get.useQuery({ id })
  const [dialog, setDialog] = useState<'cancel' | 'plan' | null>(null)
  const done = (message: string) => async () => (await utils.subscriptions.invalidate(), toast.success(message))
  const resume = api.subscriptions.resume.useMutation({ onSuccess: done('Subscription resumed') })
  const pause = api.subscriptions.pause.useMutation({ onSuccess: done('Subscription paused') })
  const portal = api.customers.portalLink.useMutation({
    onSuccess: async result => {
      await navigator.clipboard.writeText(result.url).catch(() => undefined)
      toast.success('Portal link copied', { description: 'Valid 24 hours. The customer can cancel, resume and add funds.' })
    },
  })
  if (detail.isLoading) return <Skeleton className="h-72 w-full" />
  if (!detail.data) return <EmptyState title="Subscription not found" />
  const { subscription, customer, product, invoices, events } = detail.data
  const total = (Number(subscription.unit_amount) * subscription.quantity).toFixed(2)
  const changeable = ['active', 'trialing', 'past_due'].includes(subscription.status)
  const resumable = subscription.status === 'paused' || (subscription.cancel_at_period_end && subscription.status !== 'canceled')
  const start = fromUnix(subscription.current_period_start)!
  const end = fromUnix(subscription.current_period_end)!
  const progress = Math.min(100, Math.max(0, ((Date.now() - start.getTime()) / Math.max(1, end.getTime() - start.getTime())) * 100))
  const balance = customer?.balances?.[subscription.currency]
  const latest = invoices.find(invoice => invoice.id === subscription.latest_invoice && invoice.status === 'open')

  return (
    <>
      <PageHeader
        breadcrumb={{ label: 'Subscriptions', href: '/dashboard/subscriptions' }}
        title={
          <span>
            {customer?.name || customer?.email || 'Customer'} <span className="font-normal text-secondary-text">on {product?.name ?? 'plan'}</span>
          </span>
        }
        titleAdornment={<StatusBadge kind="subscription" status={subscription.status} />}
        actions={
          <>
            {resumable && (
              <Button variant="outline" disabled={resume.isPending} onClick={() => resume.mutate({ id })}>
                <Play /> Resume
              </Button>
            )}
            {changeable && (
              <Button variant="outline" onClick={() => setDialog('plan')}>
                <ArrowRightLeft /> Change plan
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!customer} onSelect={() => customer && portal.mutate({ id: customer.id })}>
                  <ExternalLink /> Copy customer portal link
                </DropdownMenuItem>
                {changeable && (
                  <DropdownMenuItem onSelect={() => pause.mutate({ id })}>
                    <Pause /> Pause collection
                  </DropdownMenuItem>
                )}
                {subscription.status !== 'canceled' && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive" onSelect={() => setDialog('cancel')}>
                      <Ban /> Cancel subscription
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      {subscription.cancel_at_period_end && subscription.status !== 'canceled' && (
        <InfoBanner tone="warning" className="mb-6">
          <strong>Cancels on {formatDate(end)}.</strong> The customer keeps access until the end of the current period. Resume to keep billing them.
        </InfoBanner>
      )}
      {subscription.status === 'incomplete' && latest && (
        <InfoBanner
          tone="info"
          className="mb-6"
          action={
            <span className="flex gap-2">
              <Button variant="outline" size="sm" onClick={async () => (await navigator.clipboard.writeText(latest.hosted_url), toast.success('Payment page link copied'))}>
                <Copy /> Copy payment link
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href={`/dashboard/payments/${latest.id}`}>View invoice</Link>
              </Button>
            </span>
          }
        >
          <strong>Waiting for the first payment.</strong> The subscription activates as soon as invoice {latest.number} is paid.
        </InfoBanner>
      )}
      {subscription.status === 'past_due' && (
        <InfoBanner tone="warning" className="mb-6">
          <strong>Renewal not paid yet.</strong> The renewal invoice is still open. The subscription is canceled automatically after the {subscription.grace_days}-day grace period.
        </InfoBanner>
      )}
      <DetailLayout
        aside={
          <PropertyList>
            <Property label="Subscription ID">
              <CopyableId value={subscription.id} />
            </Property>
            <Property label="Customer">
              {customer ? (
                <Link href={`/dashboard/customers/${customer.id}`} className="font-semibold text-primary">
                  {customer.email ?? customer.name}
                </Link>
              ) : (
                '—'
              )}
            </Property>
            <Property label="Prepaid balance">{balance ? formatMoney(balance, subscription.currency) : formatMoney('0', subscription.currency)}</Property>
            <Property label="Collection">{subscription.collection_method === 'send_invoice' ? 'Email an invoice' : 'Balance first, then invoice'}</Property>
            <Property label="Grace period">{subscription.grace_days} days</Property>
            {subscription.trial_end && <Property label="Trial ends">{formatDate(fromUnix(subscription.trial_end))}</Property>}
            {subscription.coupon && <Property label="Coupon">{subscription.coupon}</Property>}
            <Property label="Started">{formatDateTime(fromUnix(subscription.created))}</Property>
            {subscription.canceled_at && <Property label={subscription.status === 'canceled' ? 'Canceled' : 'Cancellation requested'}>{formatDateTime(fromUnix(subscription.canceled_at))}</Property>}
            {subscription.cancellation_reason && <Property label="Reason">{subscription.cancellation_reason}</Property>}
          </PropertyList>
        }
      >
        <Section title="Plan" size="md">
          <div className="rounded-lg bg-white p-5 shadow-[0_0_0_1px_var(--border)]">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                {product ? (
                  <Link href={`/dashboard/products/${product.id}`} className="text-body-lg font-semibold text-ink hover:text-primary">
                    {product.name}
                  </Link>
                ) : (
                  <span className="text-body-lg font-semibold text-ink">Plan</span>
                )}
                <div className="text-caption text-subdued">
                  {formatMoney(subscription.unit_amount, subscription.currency)} × {subscription.quantity}
                </div>
              </div>
              <div className="text-heading font-bold tabular-nums text-ink">
                <Money amount={total} currency={subscription.currency} /> <span className="text-body font-normal text-subdued">{intervalLabel(subscription.interval, subscription.interval_count)}</span>
              </div>
            </div>
            {!['canceled', 'paused'].includes(subscription.status) && (
              <div className="mt-5">
                <div className="mb-1.5 flex justify-between text-caption text-secondary-text">
                  <span>{subscription.status === 'trialing' ? 'Trial' : 'Current period'} · {formatDate(start)}</span>
                  <span>
                    {subscription.cancel_at_period_end ? 'Ends' : 'Renews'} {formatDate(end)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-subdued">
                  <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}
          </div>
        </Section>
        <Section title="Invoices" size="md">
          {invoices.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Number</TableHead>
                  <TableHead className="text-right">Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map(invoice => (
                  <TableRow key={invoice.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/payments/${invoice.id}`)}>
                    <TableCell className="font-semibold">
                      <Money amount={invoice.amount} currency={invoice.currency} />
                      {Number(invoice.amount_from_balance) > 0 && <span className="block text-caption font-normal text-subdued">{formatMoney(invoice.amount_from_balance, invoice.currency)} paid from balance</span>}
                    </TableCell>
                    <TableCell>
                      <InvoiceStatus status={invoice.status} exception={invoice.exception} />
                    </TableCell>
                    <TableCell className="text-copy">{invoice.billing_reason?.replace(/_/g, ' ') ?? '—'}</TableCell>
                    <TableCell className="font-ui-mono text-caption text-secondary-text">{invoice.number}</TableCell>
                    <TableCell className="text-right text-secondary-text">{formatDateTime(fromUnix(invoice.created))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-body text-subdued">No invoice yet{subscription.status === 'trialing' ? ': the first one is issued when the trial ends.' : '.'}</div>
          )}
        </Section>
        <Section title="Activity" size="md">
          {events.length ? (
            <Timeline items={events.map((event, index) => ({ id: event.id, title: eventLabel(event.type), description: <span className="font-ui-mono text-caption text-subdued">{event.type}</span>, timestamp: formatDateTime(fromUnix(event.created)), tone: index === 0 ? 'accent' : eventTone(event.type) }))} />
          ) : (
            <div className="text-body text-subdued">No activity yet.</div>
          )}
        </Section>
      </DetailLayout>
      <CancelDialog subscription={subscription} open={dialog === 'cancel'} onOpenChange={open => !open && setDialog(null)} />
      <ChangePlanDialog subscription={subscription} open={dialog === 'plan'} onOpenChange={open => !open && setDialog(null)} />
    </>
  )
}
