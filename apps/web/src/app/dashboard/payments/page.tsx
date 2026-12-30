'use client'

import { ArrowLeftRight, Download, Plus, Search, SearchX } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useMemo, useState } from 'react'
import { useCreate } from '@/components/features/create/CreateProvider'
import { CursorPager } from '@/components/shared/CursorPager'
import { AssetIcon, symbolOf } from '@/components/shared/crypto'
import { SimpleSelect } from '@/components/shared/form'
import { EmptyState, FilterChips, formatDateTime, InvoiceStatus, Money, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { downloadFile, useCursorPages, useDebounced } from '@/lib/hooks'
import { api } from '@/lib/trpc'

const VIEWS = {
  all: { label: 'All', status: undefined, exception: undefined },
  open: { label: 'Awaiting payment', status: ['open'], exception: undefined },
  processing: { label: 'Confirming', status: ['processing'], exception: undefined },
  paid: { label: 'Paid', status: ['paid'], exception: undefined },
  exceptions: { label: 'Needs review', status: undefined, exception: ['underpaid', 'overpaid', 'paid_late'] },
  closed: { label: 'Expired & canceled', status: ['expired', 'canceled', 'invalid'], exception: undefined },
} as const
type View = keyof typeof VIEWS

const RANGES = [
  { value: 'all', label: 'All time' },
  { value: '1', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
]

const PaymentsContent = () => {
  const router = useRouter()
  const params = useSearchParams()
  const create = useCreate()
  const [view, setView] = useState<View>((params.get('view') as View) in VIEWS ? (params.get('view') as View) : 'all')
  const [query, setQuery] = useState('')
  const [range, setRange] = useState('all')
  const [asset, setAsset] = useState('all')
  const debounced = useDebounced(query)
  const filters = useMemo(() => {
    const from = range === 'all' ? undefined : new Date(Date.now() - Number(range) * 86_400_000)
    return { status: VIEWS[view].status ? [...VIEWS[view].status!] : undefined, exception: VIEWS[view].exception ? [...VIEWS[view].exception!] : undefined, query: debounced || undefined, from, asset: asset === 'all' ? undefined : asset }
  }, [view, debounced, range, asset])
  const pages = useCursorPages(JSON.stringify(filters))
  const list = api.payments.list.useQuery({ ...filters, limit: 25, cursor: pages.cursor }, { refetchInterval: 15_000, placeholderData: previous => previous })
  const counts = api.payments.counts.useQuery()
  const assets = api.wallets.paymentAssets.useQuery()
  const exportCsv = api.payments.exportCsv.useMutation({ onSuccess: result => downloadFile(result.filename, result.csv) })

  const chipCount = (key: View) => {
    const data = counts.data
    if (!data) return undefined
    if (key === 'all') return data.all ?? 0
    if (key === 'exceptions') return data.exceptions ?? 0
    return (VIEWS[key].status ?? []).reduce((sum, status) => sum + (data[status] ?? 0), 0)
  }

  return (
    <>
      <PageHeader
        title="Payments"
        description="Every invoice, checkout and subscription charge, with its on-chain transactions."
        actions={
          <>
            <Button variant="outline" onClick={() => exportCsv.mutate(filters)} disabled={exportCsv.isPending}>
              <Download /> Export
            </Button>
            <Button onClick={() => create.open('invoice')}>
              <Plus /> Payment request
            </Button>
          </>
        }
      />
      <FilterChips value={view} onChange={setView} options={(Object.keys(VIEWS) as View[]).map(key => ({ value: key, label: VIEWS[key].label, count: chipCount(key) }))} className="mb-4" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex h-8 w-full max-w-[360px] items-center gap-2 rounded-md bg-white px-2.5 shadow-[0_0_0_1px_var(--input)]">
          <Search className="h-3.5 w-3.5 text-subdued" />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Invoice #, email, order id, address or tx hash" className="h-full w-full bg-transparent text-body outline-none placeholder:text-disabled" />
        </div>
        <SimpleSelect value={range} onChange={setRange} options={RANGES} className="w-[150px]" />
        <SimpleSelect value={asset} onChange={setAsset} options={[{ value: 'all', label: 'All crypto' }, ...(assets.data ?? []).map(entry => ({ value: entry.code, label: `${entry.symbol} · ${entry.chainName}` }))]} className="w-[190px]" />
      </div>
      {list.isLoading ? (
        <div className="flex flex-col gap-2">{Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-10 w-full" />)}</div>
      ) : !list.data?.data.length ? (
        filters.query || view !== 'all' || range !== 'all' || asset !== 'all' ? (
          <EmptyState icon={<SearchX />} title="No matching payments" description="Try another filter or search term." />
        ) : (
          <EmptyState icon={<ArrowLeftRight />} title="No payments yet" description="Payments appear here as soon as a customer opens a checkout." action={<Button onClick={() => create.open('invoice')}><Plus /> Create a payment request</Button>} />
        )
      ) : (
        <>
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="w-[1%]" />
                <TableHead>Status</TableHead>
                <TableHead>Paid with</TableHead>
                <TableHead className="hidden lg:table-cell">Description</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden xl:table-cell">Invoice</TableHead>
                <TableHead className="text-right">Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.data.map(invoice => {
                const paidWith = [...new Set((invoice.payments ?? []).filter(payment => payment.status !== 'failed').map(payment => payment.asset))]
                return (
                  <TableRow key={invoice.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/payments/${invoice.id}`)}>
                    <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-ink">
                      <Money amount={invoice.amount} currency={invoice.currency} showCode={false} />
                    </TableCell>
                    <TableCell className="pr-3 text-secondary-text">{invoice.currency}</TableCell>
                    <TableCell>
                      <InvoiceStatus status={invoice.status} exception={invoice.exception} />
                    </TableCell>
                    <TableCell>
                      {paidWith.length ? (
                        <span className="flex items-center gap-1.5">
                          {paidWith.slice(0, 2).map(code => <AssetIcon key={code} symbol={symbolOf(code)} size={20} />)}
                          <span className="truncate text-copy">{paidWith.map(code => code.replace(/_/g, ' ')).join(', ')}</span>
                        </span>
                      ) : (
                        <span className="text-subdued">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden max-w-[220px] truncate text-copy lg:table-cell">{invoice.description ?? invoice.order_id ?? '—'}</TableCell>
                    <TableCell className="max-w-[220px] truncate text-copy">{invoice.customer_email ?? '—'}</TableCell>
                    <TableCell className="hidden font-ui-mono text-caption text-secondary-text xl:table-cell">{invoice.number}</TableCell>
                    <TableCell className="whitespace-nowrap text-right text-secondary-text">{formatDateTime(new Date(invoice.created! * 1000))}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <CursorPager page={pages.page} hasMore={list.data.hasMore} onPrevious={pages.previous} onNext={() => pages.next(list.data?.nextCursor)} count={list.data.data.length} />
        </>
      )}
    </>
  )
}

export default function PaymentsPage() {
  return (
    <Suspense>
      <PaymentsContent />
    </Suspense>
  )
}
