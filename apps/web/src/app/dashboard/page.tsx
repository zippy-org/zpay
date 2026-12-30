'use client'

import { AlertTriangle, ArrowUpRight } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { SetupGuide } from '@/components/features/home/SetupGuide'
import { TrendChart } from '@/components/features/home/TrendChart'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { AssetIcon, symbolOf } from '@/components/shared/crypto'
import { Segmented } from '@/components/shared/form'
import { EmptyState, formatMoney, formatNumber, formatPercent, formatRelative, InvoiceStatus, MetricCard, Money, OverviewGrid, Section } from '@/components/shared/page'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/trpc'

const RANGES = { '7d': 7, '30d': 30, '90d': 90, '12m': 365 } as const
type RangeKey = keyof typeof RANGES

const dayStart = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))

export default function HomePage() {
  const { store } = useDashboard()
  const [range, setRange] = useState<RangeKey>('30d')
  const window = useMemo(() => {
    const to = new Date()
    const from = dayStart(new Date(Date.now() - (RANGES[range] - 1) * 86_400_000))
    return { from, to }
  }, [range])
  const today = useMemo(() => ({ from: dayStart(new Date()), to: new Date() }), [])
  const overview = api.treasury.overview.useQuery(window, { refetchInterval: 30_000 })
  const todayStats = api.treasury.overview.useQuery(today, { refetchInterval: 15_000 })
  const recent = api.payments.list.useQuery({ limit: 8 }, { refetchInterval: 15_000 })
  const currency = overview.data?.currency ?? store?.defaultCurrency ?? 'USD'
  const labels = (overview.data?.series ?? []).map(point => new Date(point.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))
  const attention = (overview.data?.needsAttention ?? 0) + (overview.data?.pendingRefunds ?? 0) + (overview.data?.pendingPayouts ?? 0)

  return (
    <>
      <Section title="Today">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0">
            <div className="text-body text-subdued">Gross volume</div>
            <div className="text-heading font-bold text-ink tabular-nums">{formatMoney(todayStats.data?.grossVolume ?? 0, currency)}</div>
            <div className="text-caption text-subdued">
              {formatNumber(todayStats.data?.paidCount)} payments · {formatNumber(todayStats.data?.openInvoices)} awaiting payment
            </div>
          </div>
          <div className="flex flex-col gap-2 border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div className="text-body font-semibold text-ink">Needs attention</div>
            {attention === 0 ? (
              <div className="text-body text-subdued">Nothing to review. 🎉</div>
            ) : (
              <>
                {(overview.data?.needsAttention ?? 0) > 0 && (
                  <Link href="/dashboard/payments?view=exceptions" className="flex items-center justify-between rounded-md px-2 py-1.5 text-body hover:bg-surface-hover">
                    <span className="flex items-center gap-2"><AlertTriangle className="h-3.5 w-3.5 text-status-warning-fg" />Partial, over or late payments</span>
                    <span className="font-semibold tabular-nums">{overview.data?.needsAttention}</span>
                  </Link>
                )}
                {(overview.data?.pendingRefunds ?? 0) > 0 && (
                  <Link href="/dashboard/refunds" className="flex items-center justify-between rounded-md px-2 py-1.5 text-body hover:bg-surface-hover">
                    <span>Refunds in progress</span>
                    <span className="font-semibold tabular-nums">{overview.data?.pendingRefunds}</span>
                  </Link>
                )}
                {(overview.data?.pendingPayouts ?? 0) > 0 && (
                  <Link href="/dashboard/payouts" className="flex items-center justify-between rounded-md px-2 py-1.5 text-body hover:bg-surface-hover">
                    <span>Payouts to send</span>
                    <span className="font-semibold tabular-nums">{overview.data?.pendingPayouts}</span>
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </Section>

      <SetupGuide />

      <Section title="Your overview" actions={<Segmented value={range} onChange={setRange} options={(Object.keys(RANGES) as RangeKey[]).map(key => ({ value: key, label: key }))} />}>
        <OverviewGrid>
          <MetricCard title="Gross volume" hint="Paid invoices, converted to your currency" value={formatMoney(overview.data?.grossVolume ?? 0, currency)} footer={{ label: `${range} · ${currency}`, href: '/dashboard/payments', linkLabel: 'View payments' }}>
            <TrendChart labels={labels} data={(overview.data?.series ?? []).map(point => Number(point.volume))} currency={currency} type="area" />
          </MetricCard>
          <MetricCard title="Successful payments" value={formatNumber(overview.data?.paidCount)} caption={`${formatPercent((overview.data?.conversionRate ?? 0) * 100)} of invoices paid`}>
            <TrendChart labels={labels} data={(overview.data?.series ?? []).map(point => point.count)} currency={null} type="bar" />
          </MetricCard>
          <MetricCard title="Volume by crypto" hint="Confirmed payments in the period" footer={{ label: 'All assets', href: '/dashboard/balances', linkLabel: 'Balances' }}>
            {overview.data?.byAsset.length ? (
              <ul className="flex flex-col gap-2.5">
                {overview.data.byAsset.slice(0, 6).map(entry => {
                  const max = Number(overview.data!.byAsset[0]!.volume) || 1
                  return (
                    <li key={entry.asset} className="flex items-center gap-2.5">
                      <AssetIcon symbol={symbolOf(entry.asset)} chain={entry.asset.includes('_') ? entry.asset.split('_')[1]!.toLowerCase().replace('ethereum', 'ethereum') : undefined} size={22} />
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between text-body">
                          <span className="truncate font-medium text-ink">{entry.asset.replace(/_/g, ' · ')}</span>
                          <span className="tabular-nums text-copy">{formatMoney(entry.volume, currency)}</span>
                        </div>
                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-subdued">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${(Number(entry.volume) / max) * 100}%` }} />
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <div className="flex h-full items-center justify-center text-body text-subdued">No confirmed payment yet</div>
            )}
          </MetricCard>
          <MetricCard title="Average order" value={formatMoney(overview.data?.averageOrder ?? 0, currency)} caption={`${formatNumber(overview.data?.newCustomers)} new customers`} />
          <MetricCard title="Monthly recurring revenue" value={formatMoney(overview.data?.mrr ?? 0, currency)} caption={`${formatNumber(overview.data?.activeSubscriptions)} active · ${formatNumber(overview.data?.pastDueSubscriptions)} past due`} footer={{ label: 'Subscriptions', href: '/dashboard/subscriptions', linkLabel: 'View' }} />
          <MetricCard title="Fees paid to ZPay" value={formatMoney(0, currency)} caption="0% processing fee — you only pay network fees." />
        </OverviewGrid>
      </Section>

      <Section title="Recent payments" actions={<Link href="/dashboard/payments" className="inline-flex items-center gap-1 text-body font-semibold text-primary">View all <ArrowUpRight className="h-3.5 w-3.5" /></Link>}>
        {recent.data?.data.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Paid with</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="text-right">Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recent.data.data.map(invoice => (
                <TableRow key={invoice.id} className="cursor-pointer" onClick={() => (location.href = `/dashboard/payments/${invoice.id}`)}>
                  <TableCell><Money amount={invoice.amount} currency={invoice.currency} /></TableCell>
                  <TableCell><InvoiceStatus status={invoice.status} exception={invoice.exception} /></TableCell>
                  <TableCell>
                    <span className="flex -space-x-1">
                      {[...new Set((invoice.payments ?? []).map(payment => payment.asset))].slice(0, 3).map(asset => <AssetIcon key={asset} symbol={symbolOf(asset)} size={20} />)}
                      {!invoice.payments?.length && <span className="text-subdued">—</span>}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-[220px] truncate text-copy">{invoice.customer_email ?? '—'}</TableCell>
                  <TableCell className="text-right text-secondary-text">{formatRelative(invoice.created)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState title="No payments yet" description="Create a payment request or a payment link to receive your first crypto payment." />
        )}
      </Section>
    </>
  )
}
