'use client'

/* eslint-disable @next/next/no-img-element */
import { Package, Plus, Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useCreate } from '@/components/features/create/CreateProvider'
import { FilterChips, EmptyState, formatDate, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useDebounced } from '@/lib/hooks'
import { priceLabel } from '@/lib/pricing'
import { api } from '@/lib/trpc'

export default function ProductsPage() {
  const router = useRouter()
  const create = useCreate()
  const [view, setView] = useState<'active' | 'archived'>('active')
  const [query, setQuery] = useState('')
  const debounced = useDebounced(query)
  const list = api.catalog.products.useQuery({ active: view === 'active', query: debounced || undefined })
  return (
    <>
      <PageHeader title="Product catalog" description="Products and prices you sell with payment links, checkout sessions and subscriptions." actions={<Button onClick={() => create.open('product')}><Plus /> Add product</Button>} />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <FilterChips value={view} onChange={setView} options={[{ value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }]} />
        <div className="flex h-8 w-full max-w-[300px] items-center gap-2 rounded-md bg-white px-2.5 shadow-[0_0_0_1px_var(--input)]">
          <Search className="h-3.5 w-3.5 text-subdued" />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search products" className="h-full w-full bg-transparent text-body outline-none placeholder:text-disabled" />
        </div>
      </div>
      {list.isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : !list.data?.data.length ? (
        <EmptyState icon={<Package />} title={view === 'active' ? 'No products yet' : 'No archived product'} description="Add a product with a one-off or recurring price." action={view === 'active' && <Button onClick={() => create.open('product')}><Plus /> Add product</Button>} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Pricing</TableHead>
              <TableHead className="text-right">Created</TableHead>
              <TableHead className="text-right">Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.data.data.map(product => (
              <TableRow key={product.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/products/${product.id}`)}>
                <TableCell>
                  <span className="flex items-center gap-3">
                    {product.images[0] ? <img src={product.images[0]} alt="" className="h-9 w-9 rounded-md object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-md bg-surface-subdued text-subdued"><Package className="h-4 w-4" /></span>}
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{product.name}</span>
                      {product.description && <span className="block max-w-[320px] truncate text-caption text-subdued">{product.description}</span>}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="text-copy">{product.prices?.length ? `${priceLabel(product.prices[0]!)}${product.prices.length > 1 ? ` + ${product.prices.length - 1} more` : ''}` : 'No price'}</TableCell>
                <TableCell className="text-right text-secondary-text">{formatDate(new Date(product.created! * 1000))}</TableCell>
                <TableCell className="text-right text-secondary-text">{formatDate(new Date(product.updated! * 1000))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
