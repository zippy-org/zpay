'use client'

import { Plus, Search, User } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useCreate } from '@/components/features/create/CreateProvider'
import { CursorPager } from '@/components/shared/CursorPager'
import { EmptyState, formatDate, formatMoney, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCursorPages, useDebounced } from '@/lib/hooks'
import { api } from '@/lib/trpc'

export default function CustomersPage() {
  const router = useRouter()
  const create = useCreate()
  const [query, setQuery] = useState('')
  const debounced = useDebounced(query)
  const pages = useCursorPages(debounced)
  const list = api.customers.list.useQuery({ query: debounced || undefined, cursor: pages.cursor }, { placeholderData: previous => previous })
  return (
    <>
      <PageHeader title="Customers" description="People who paid you, with their prepaid balances and subscriptions." actions={<Button onClick={() => create.open('customer')}><Plus /> Add customer</Button>} />
      <div className="mb-3 flex h-8 w-full max-w-[360px] items-center gap-2 rounded-md bg-white px-2.5 shadow-[0_0_0_1px_var(--input)]">
        <Search className="h-3.5 w-3.5 text-subdued" />
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by email, name or id" className="h-full w-full bg-transparent text-body outline-none placeholder:text-disabled" />
      </div>
      {list.isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : !list.data?.data.length ? (
        <EmptyState icon={<User />} title={debounced ? 'No matching customer' : 'No customers yet'} description="Customers are created automatically at checkout, or manually." action={!debounced && <Button onClick={() => create.open('customer')}><Plus /> Add customer</Button>} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Email</TableHead>
                <TableHead className="text-right">Payments</TableHead>
                <TableHead className="text-right">Total spent</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="text-right">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.data.map(customer => {
                const balances = Object.entries(customer.balances ?? {}).filter(([, amount]) => Number(amount) !== 0)
                return (
                  <TableRow key={customer.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/customers/${customer.id}`)}>
                    <TableCell className="font-semibold text-ink">{customer.name || '—'}</TableCell>
                    <TableCell className="text-copy">{customer.email ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{customer.payments_count}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(customer.total_spent) > 0 ? formatMoney(customer.total_spent, 'USD') : '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{balances.length ? balances.map(([code, amount]) => formatMoney(amount, code)).join(' · ') : '—'}</TableCell>
                    <TableCell className="text-right text-secondary-text">{formatDate(new Date(customer.created! * 1000))}</TableCell>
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
