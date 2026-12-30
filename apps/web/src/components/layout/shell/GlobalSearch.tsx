'use client'

import { CornerDownLeft, FileText, Package, Repeat, Search, Send, User } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { formatMoney } from '@/components/shared/page'
import { api } from '@/lib/trpc'
import { cn } from '@/lib/utils'
import { ADMIN_NAVIGATION, PRIMARY_NAVIGATION, PRODUCT_NAVIGATION, SETUP_NAVIGATION } from './navigation'

type Result = { id: string; label: string; detail?: string; href: string; group: 'Pages' | 'Payments' | 'Customers' | 'Products' | 'Subscriptions' | 'Payouts' }

const PAGES: Result[] = [
  ...PRIMARY_NAVIGATION,
  ...PRODUCT_NAVIGATION,
  ...SETUP_NAVIGATION,
  ...ADMIN_NAVIGATION,
  { label: 'API keys', href: '/dashboard/developers/api-keys' },
  { label: 'Webhooks', href: '/dashboard/developers/webhooks' },
  { label: 'Events', href: '/dashboard/developers/events' },
  { label: 'API logs', href: '/dashboard/developers/logs' },
  { label: 'Team', href: '/dashboard/settings/team' },
  { label: 'Payment settings', href: '/dashboard/settings/payments' },
  { label: 'Notifications', href: '/dashboard/settings/notifications' },
  { label: 'Profile & security', href: '/dashboard/settings/profile' },
  { label: 'Business details', href: '/dashboard/settings/general' },
  { label: 'Audit log', href: '/dashboard/settings/audit' },
  { label: 'Get started', href: '/dashboard/get-started' },
].map(entry => ({ id: entry.href, label: entry.label, href: entry.href, group: 'Pages' as const }))

const ICONS = { Payments: FileText, Customers: User, Products: Package, Subscriptions: Repeat, Payouts: Send, Pages: null } as const

/** ⌘K search: pages + server-side search by id, number, email, address or transaction hash. */
export const GlobalSearch = () => {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 200)
    return () => clearTimeout(timer)
  }, [query])

  const search = api.search.query.useQuery({ q: debounced }, { enabled: open && debounced.length >= 2, staleTime: 10_000 })

  const results = useMemo<Result[]>(() => {
    const normalized = query.trim().toLowerCase()
    const pages = (normalized ? PAGES.filter(page => page.label.toLowerCase().includes(normalized)) : PAGES).slice(0, normalized ? 5 : 8)
    const data = search.data
    if (!data || normalized.length < 2) return pages
    return [
      ...data.invoices.map(invoice => ({ id: invoice.id, label: `${formatMoney(invoice.amount, invoice.currency)} · ${invoice.number}`, detail: `${invoice.status}${invoice.customerEmail ? ` · ${invoice.customerEmail}` : ''}`, href: `/dashboard/payments/${invoice.id}`, group: 'Payments' as const })),
      ...data.customers.map(customer => ({ id: customer.id, label: customer.name || customer.email || customer.id, detail: customer.email, href: `/dashboard/customers/${customer.id}`, group: 'Customers' as const })),
      ...data.products.map(product => ({ id: product.id, label: product.name, detail: product.active ? undefined : 'archived', href: `/dashboard/products/${product.id}`, group: 'Products' as const })),
      ...data.subscriptions.map(subscription => ({ id: subscription.id, label: subscription.id, detail: subscription.status, href: `/dashboard/subscriptions/${subscription.id}`, group: 'Subscriptions' as const })),
      ...data.payouts.map(payout => ({ id: payout.id, label: `${payout.asset.replace(/_/g, ' ')} → ${payout.destination.slice(0, 8)}…${payout.destination.slice(-6)}`, detail: payout.status, href: `/dashboard/payouts?view=all&focus=${payout.id}`, group: 'Payouts' as const })),
      ...pages,
    ]
  }, [query, search.data])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
        setOpen(true)
      }
    }
    const onClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [])

  useEffect(() => setHighlight(0), [results.length])

  const go = (result: Result) => {
    setOpen(false)
    setQuery('')
    inputRef.current?.blur()
    router.push(result.href)
  }

  let lastGroup: string | null = null
  return (
    <div ref={containerRef} className="relative w-full max-w-[360px]">
      <div className={cn('flex h-9 items-center gap-2 rounded-md bg-surface-subdued px-3 transition-shadow', open && 'bg-white shadow-[0_0_0_1px_var(--input)]')}>
        <Search className="h-3.5 w-3.5 shrink-0 text-secondary-text" strokeWidth={2.25} />
        <input
          ref={inputRef}
          value={query}
          onChange={event => {
            setQuery(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={event => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setHighlight(index => Math.min(index + 1, results.length - 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setHighlight(index => Math.max(index - 1, 0))
            } else if (event.key === 'Enter' && results[highlight]) {
              event.preventDefault()
              go(results[highlight])
            } else if (event.key === 'Escape') {
              setOpen(false)
              inputRef.current?.blur()
            }
          }}
          placeholder="Search payments, customers, addresses, tx hashes…"
          aria-label="Search"
          className="h-full w-full bg-transparent text-body text-ink outline-none placeholder:text-secondary-text"
        />
        {!open && <kbd className="hidden shrink-0 rounded border border-border-strong bg-white px-1 text-2xs font-medium text-subdued lg:inline">⌘K</kbd>}
      </div>
      {open && (
        <div className="absolute left-0 top-[calc(100%+6px)] z-50 w-[460px] max-w-[calc(100vw-32px)] overflow-hidden rounded-lg bg-white py-1 shadow-lg">
          {results.length === 0 ? (
            <div className="px-3 py-6 text-center text-body text-subdued">{search.isFetching ? 'Searching…' : `No results for “${query}”`}</div>
          ) : (
            results.map((result, index) => {
              const showGroup = result.group !== lastGroup
              lastGroup = result.group
              const Icon = ICONS[result.group]
              return (
                <div key={`${result.group}-${result.id}`}>
                  {showGroup && <div className="px-3 pb-1 pt-2 text-caption font-medium text-subdued">{result.group}</div>}
                  <button
                    type="button"
                    onMouseEnter={() => setHighlight(index)}
                    onClick={() => go(result)}
                    className={cn('mx-1 flex w-[calc(100%-8px)] items-center gap-2 rounded-md px-2 py-1.5 text-left text-body', index === highlight && 'bg-surface-hover')}
                  >
                    {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-subdued" />}
                    <span className="truncate font-medium text-ink">{result.label}</span>
                    {result.detail && <span className="truncate text-subdued">{result.detail}</span>}
                    {index === highlight && <CornerDownLeft className="ml-auto h-3.5 w-3.5 shrink-0 text-subdued" />}
                  </button>
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
