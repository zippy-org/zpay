'use client'

import { Plus, Repeat, SearchX } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { useCreate } from '@/components/features/create/CreateProvider'
import { CursorPager } from '@/components/shared/CursorPager'
import { KpiStrip } from '@/components/shared/KpiStrip'
import { EmptyState, FilterChips, formatDate, formatMoney, fromUnix, Money, PageHeader, StatusBadge } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCursorPages } from '@/lib/hooks'
import { intervalLabel } from '@/lib/pricing'
import { api } from '@/lib/trpc'

const VIEWS = {
  all: { label: 'All', status: undefined },
  active: { label: 'Active', status: ['active'] },
  trialing: { label: 'Trialing', status: ['trialing'] },
  past_due: { label: 'Past due', status: ['past_due', 'unpaid', 'incomplete'] },
  paused: { label: 'Paused', status: ['paused'] },
  canceled: { label: 'Canceled', status: ['canceled'] },
} as const
type View = keyof typeof VIEWS

export default function SubscriptionsPage() {
  const router = useRouter()
  const create = useCreate()
  const [view, setView] = useState<View>('all')
  const filters = useMemo(() => ({ status: VIEWS[view].status ? [...VIEWS[view].status!] : undefined }), [view])
  const pages = useCursorPages(view)
  const list = api.subscriptions.list.useQuery({ ...filters, cursor: pages.cursor }, { placeholderData: previous => previous })
  const counts = api.subscriptions.counts.useQuery()
  const summary = api.subscriptions.summary.useQuery()
  const count = (key: View) => (counts.data ? (key === 'all' ? Object.values(counts.data).reduce((sum, value) => sum + value, 0) : (VIEWS[key].status ?? []).reduce((sum, status) => sum + (counts.data![status] ?? 0), 0)) : undefined)
  const mrr = summary.data?.mrr ?? []

  return (
    <>
      <PageHeader title="Subscriptions" description="Recurring crypto billing: renewal invoices are issued and paid from customer balances automatically." actions={<Button onClick={() => create.open('subscription')}><Plus /> New subscription</Button>} />
      <KpiStrip
        items={[
          { label: 'Monthly recurring revenue', value: mrr.length ? mrr.map(entry => formatMoney(entry.amount, entry.currency)).join(' · ') : formatMoney('0', 'USD') },
          { label: 'Active subscriptions', value: count('active') ?? '—', hint: `${count('trialing') ?? 0} trialing` },
          { label: 'Past due', value: count('past_due') ?? '—', tone: count('past_due') ? 'warning' : 'default', hint: 'Waiting for a renewal payment' },
          { label: 'Last 30 days', value: `+${summary.data?.started30d ?? 0} / −${summary.data?.churned30d ?? 0}`, hint: 'New vs ended' },
        ]}
      />
      <FilterChips value={view} onChange={setView} options={(Object.keys(VIEWS) as View[]).map(key => ({ value: key, label: VIEWS[key].label, count: count(key) }))} className="mb-4" />
      {list.isLoading ? (
        <div className="flex flex-col gap-2">{Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-10 w-full" />)}</div>
      ) : !list.data?.data.length ? (
        view !== 'all' ? (
          <EmptyState icon={<SearchX />} title="No subscriptions in this view" />
        ) : (
          <EmptyState icon={<Repeat />} title="No subscriptions yet" description="Sell a recurring price through a payment link, or start a subscription for an existing customer." action={<Button onClick={() => create.open('subscription')}><Plus /> Create a subscription</Button>} />
        )
      ) : (
        <>
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Next renewal</TableHead>
                <TableHead className="text-right">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.data.map(subscription => (
                <TableRow key={subscription.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/subscriptions/${subscription.id}`)}>
                  <TableCell>
                    <span className="block max-w-[240px] truncate font-semibold text-ink">{subscription.customer_name || subscription.customer_email}</span>
                    {subscription.customer_name && <span className="block max-w-[240px] truncate text-caption text-subdued">{subscription.customer_email}</span>}
                  </TableCell>
                  <TableCell className="text-copy">{subscription.product_name ?? '—'}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5">
                      <StatusBadge kind="subscription" status={subscription.status} />
                      {subscription.cancel_at_period_end && <span className="text-caption text-subdued">Cancels {formatDate(fromUnix(subscription.current_period_end))}</span>}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    <Money amount={(Number(subscription.unit_amount) * subscription.quantity).toFixed(2)} currency={subscription.currency} />
                    <span className="text-subdued"> {intervalLabel(subscription.interval, subscription.interval_count)}</span>
                  </TableCell>
                  <TableCell className="text-copy">{['canceled', 'paused'].includes(subscription.status) || subscription.cancel_at_period_end ? '—' : formatDate(fromUnix(subscription.current_period_end))}</TableCell>
                  <TableCell className="text-right text-secondary-text">{formatDate(fromUnix(subscription.created))}</TableCell>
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
