'use client'

import { AlertCircle, ArrowLeft, ArrowUpRight, Loader2, Plus, Receipt, Repeat, Wallet } from 'lucide-react'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { HostedCard, HostedShell } from '@/components/hosted/HostedShell'
import { ConfirmProvider, useConfirm } from '@/components/shared/ConfirmProvider'
import { SimpleSelect } from '@/components/shared/form'
import { formatDate, formatMoney, fromUnix, InvoiceStatus, StatusBadge } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { intervalLabel } from '@/lib/pricing'
import { api } from '@/lib/trpc'

const SectionTitle = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <h2 className="mb-3 flex items-center gap-2 text-body-lg font-semibold text-ink">
    <span className="text-subdued [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
    {children}
  </h2>
)

const Portal = () => {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const confirm = useConfirm()
  const utils = api.useUtils()
  const portal = api.public.portal.useQuery({ token }, { retry: false })
  const refresh = () => utils.public.portal.invalidate({ token })
  const cancel = api.public.portalCancel.useMutation({ onSuccess: async () => (await refresh(), toast.success('Your subscription will end at the end of the period')) })
  const resume = api.public.portalResume.useMutation({ onSuccess: async () => (await refresh(), toast.success('Subscription resumed')) })
  const topUp = api.public.portalTopUp.useMutation({ onSuccess: result => router.push(`/pay/${result.invoiceId}`) })
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<string | null>(null)

  if (portal.isLoading)
    return (
      <HostedShell store={null} wide>
        <Skeleton className="h-[480px] w-full rounded-xl" />
      </HostedShell>
    )
  if (!portal.data)
    return (
      <HostedShell store={null}>
        <HostedCard className="flex flex-col items-center gap-3 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-status-danger-bg text-status-danger-fg">
            <AlertCircle />
          </span>
          <h1 className="text-heading font-bold text-ink">Link expired</h1>
          <p className="text-body text-copy">{portal.error?.message ?? 'This billing link is no longer valid.'} For security, billing links are valid for 24 hours.</p>
        </HostedCard>
      </HostedShell>
    )

  const { store, customer, subscriptions, invoices, transactions, returnUrl, livemode } = portal.data
  const balances = Object.entries(customer.balances ?? {})
  const currencies = [...new Set([...subscriptions.map(entry => entry.currency), ...balances.map(([code]) => code)])]
  const topUpCurrency = currency ?? currencies[0] ?? 'USD'
  const live = subscriptions.filter(entry => entry.status !== 'canceled')
  const openInvoices = invoices.filter(invoice => invoice.status === 'open')

  return (
    <HostedShell store={store} livemode={livemode} wide>
      {returnUrl && (
        <a href={returnUrl} className="mb-4 inline-flex items-center gap-1 text-body font-semibold text-secondary-text hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Return to {store.name}
        </a>
      )}
      <div className="mb-6">
        <h1 className="text-[28px] font-bold leading-9 tracking-tight text-ink">Billing</h1>
        <p className="text-body text-secondary-text">
          {customer.name ? `${customer.name} · ` : ''}
          {customer.email}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-5">
          {openInvoices.length > 0 && (
            <HostedCard className="bg-status-warning-bg p-5 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-body font-semibold text-ink">
                    {openInvoices.length} invoice{openInvoices.length > 1 ? 's' : ''} waiting for payment
                  </div>
                  <div className="text-caption text-secondary-text">Pay now to keep your subscription active.</div>
                </div>
                <Button asChild style={{ background: 'var(--brand)' }}>
                  <a href={openInvoices[0]!.hosted_url}>
                    Pay {formatMoney(openInvoices[0]!.amount_remaining, openInvoices[0]!.currency)} <ArrowUpRight />
                  </a>
                </Button>
              </div>
            </HostedCard>
          )}

          <HostedCard>
            <SectionTitle icon={<Repeat />}>Subscriptions</SectionTitle>
            {live.length ? (
              <div className="flex flex-col divide-y divide-border">
                {live.map(subscription => (
                  <div key={subscription.id} className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-body font-semibold text-ink">{subscription.product_name}</span>
                        <StatusBadge kind="subscription" status={subscription.status} />
                      </div>
                      <div className="text-body tabular-nums text-copy">
                        {formatMoney((Number(subscription.unit_amount) * subscription.quantity).toFixed(2), subscription.currency)} {intervalLabel(subscription.interval, subscription.interval_count)}
                      </div>
                      <div className="text-caption text-subdued">
                        {subscription.cancel_at_period_end
                          ? `Ends on ${formatDate(fromUnix(subscription.current_period_end))}`
                          : subscription.status === 'trialing'
                            ? `Trial ends ${formatDate(fromUnix(subscription.trial_end ?? subscription.current_period_end))}`
                            : subscription.status === 'paused'
                              ? 'Paused'
                              : `Renews on ${formatDate(fromUnix(subscription.current_period_end))}`}
                      </div>
                    </div>
                    {subscription.cancel_at_period_end || subscription.status === 'paused' ? (
                      <Button variant="outline" disabled={resume.isPending} onClick={() => resume.mutate({ token, subscriptionId: subscription.id })}>
                        {resume.isPending && <Loader2 className="animate-spin" />}
                        Resume subscription
                      </Button>
                    ) : (
                      ['active', 'trialing', 'past_due'].includes(subscription.status) && (
                        <Button
                          variant="outline"
                          disabled={cancel.isPending}
                          onClick={async () =>
                            (await confirm({ title: `Cancel ${subscription.product_name}?`, description: `You keep access until ${formatDate(fromUnix(subscription.current_period_end))}. You can resume any time before that date.`, confirmLabel: 'Cancel subscription', destructive: true })) &&
                            cancel.mutate({ token, subscriptionId: subscription.id })
                          }
                        >
                          Cancel subscription
                        </Button>
                      )
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-body text-subdued">No active subscription.</p>
            )}
          </HostedCard>

          <HostedCard>
            <SectionTitle icon={<Receipt />}>Billing history</SectionTitle>
            {invoices.length ? (
              <div className="flex flex-col divide-y divide-border">
                {invoices.map(invoice => (
                  <a key={invoice.id} href={invoice.hosted_url} className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-3 hover:bg-surface-hover">
                    <span className="min-w-0">
                      <span className="block text-body font-semibold tabular-nums text-ink">{formatMoney(invoice.amount, invoice.currency)}</span>
                      <span className="block truncate text-caption text-subdued">
                        {formatDate(fromUnix(invoice.created))} · {invoice.number}
                        {invoice.description ? ` · ${invoice.description}` : ''}
                      </span>
                    </span>
                    <InvoiceStatus status={invoice.status} exception={invoice.exception} />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-body text-subdued">No invoice yet.</p>
            )}
          </HostedCard>
        </div>

        <div className="flex flex-col gap-5">
          <HostedCard className="p-5 sm:p-6">
            <SectionTitle icon={<Wallet />}>Prepaid balance</SectionTitle>
            {balances.length ? (
              <div className="mb-4 flex flex-col gap-1">
                {balances.map(([code, value]) => (
                  <div key={code} className="text-[24px] font-bold leading-8 tabular-nums text-ink">
                    {formatMoney(value, code)}
                  </div>
                ))}
              </div>
            ) : (
              <div className="mb-4 text-[24px] font-bold leading-8 tabular-nums text-ink">{formatMoney('0', topUpCurrency)}</div>
            )}
            <p className="mb-4 text-caption text-secondary-text">Renewals are paid from your balance first, so you never miss one. Top up once with crypto, renew automatically.</p>
            <form
              className="flex flex-col gap-2"
              onSubmit={event => {
                event.preventDefault()
                topUp.mutate({ token, amount, currency: topUpCurrency })
              }}
            >
              <div className="flex gap-2">
                <Input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value.replace(',', '.').replace(/[^0-9.]/g, ''))} placeholder="50.00" aria-label="Amount" />
                {currencies.length > 1 && <SimpleSelect value={topUpCurrency} onChange={setCurrency} options={currencies.map(code => ({ value: code, label: code }))} className="w-[90px]" />}
              </div>
              {topUp.error && <p className="text-caption text-destructive">{topUp.error.message}</p>}
              <Button type="submit" disabled={!Number(amount) || topUp.isPending} style={{ background: 'var(--brand)' }}>
                {topUp.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                Add funds
              </Button>
            </form>
            {transactions.length > 0 && (
              <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
                {transactions.slice(0, 6).map(entry => (
                  <div key={entry.id} className="flex items-center justify-between gap-2 text-caption">
                    <span className="min-w-0 truncate text-copy">{entry.description || entry.type.replace(/_/g, ' ')}</span>
                    <span className={Number(entry.amount) >= 0 ? 'tabular-nums text-status-success-fg' : 'tabular-nums text-copy'}>
                      {Number(entry.amount) >= 0 ? '+' : ''}
                      {formatMoney(entry.amount, entry.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </HostedCard>
        </div>
      </div>
    </HostedShell>
  )
}

export default function CustomerPortalPage() {
  return (
    <ConfirmProvider>
      <Portal />
    </ConfirmProvider>
  )
}
