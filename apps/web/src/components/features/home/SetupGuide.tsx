'use client'

import { Check, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { api } from '@/lib/trpc'
import { cn } from '@/lib/utils'

/** Stripe-like "Get started" checklist driven by real store state. */
export const SetupGuide = ({ full = false }: { full?: boolean }) => {
  const { store } = useDashboard()
  const links = api.checkout.links.useQuery(undefined, { enabled: Boolean(store) })
  const webhooks = api.developers.webhooks.useQuery(undefined, { enabled: Boolean(store) })
  const themes = api.branding.list.useQuery(undefined, { enabled: Boolean(store) })
  const counts = api.payments.counts.useQuery(undefined, { enabled: Boolean(store) })
  if (!store) return null
  const steps = [
    { title: 'Add a test wallet', description: 'Connect where test payments land (testnets).', href: '/dashboard/wallets', done: store.walletCounts.test > 0 },
    { title: 'Run a test payment', description: 'Create a payment request and press “Simulate payment”.', href: '/dashboard/payments', done: (counts.data?.paid ?? 0) > 0 },
    { title: 'Design your checkout', description: 'Logo, colors and layout (Stripe, Shopify or Minimal).', href: '/dashboard/branding', done: (themes.data ?? []).some(theme => theme.updated !== theme.created) || Boolean(store.logoUrl) },
    { title: 'Create a payment link', description: 'Sell without code: share a link or a QR code.', href: '/dashboard/payment-links/new', done: (links.data?.data.length ?? 0) > 0 },
    { title: 'Listen to webhooks', description: 'Get notified when an invoice is paid.', href: '/dashboard/developers/webhooks', done: (webhooks.data?.length ?? 0) > 0 },
    { title: 'Go live', description: 'Add a mainnet wallet and switch off test mode.', href: '/dashboard/wallets', done: store.walletCounts.live > 0 },
  ]
  const done = steps.filter(step => step.done).length
  if (!full && done === steps.length) return null
  return (
    <section className="mb-10 rounded-xl bg-surface-subdued p-2">
      <div className="flex items-center justify-between px-3 pb-2 pt-2">
        <div>
          <h2 className="text-lead font-bold text-ink">Get started with ZPay</h2>
          <p className="text-body text-subdued">
            {done} of {steps.length} steps complete
          </p>
        </div>
        <div className="h-1.5 w-32 overflow-hidden rounded-full bg-white">
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
        {steps.map(step => (
          <Link key={step.title} href={step.href} className="group flex items-start gap-3 rounded-lg bg-white p-4 shadow-[0_0_0_1px_rgba(64,68,82,0.08)] transition-shadow hover:shadow-[0_0_0_1px_rgba(64,68,82,0.16),0_2px_6px_rgba(0,0,0,0.05)]">
            <span className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', step.done ? 'border-status-success-fg bg-status-success-fg text-white' : 'border-border-strong')}>{step.done && <Check className="h-3 w-3" strokeWidth={3} />}</span>
            <span className="min-w-0 flex-1">
              <span className={cn('block text-body font-semibold', step.done ? 'text-subdued line-through' : 'text-ink')}>{step.title}</span>
              <span className="block text-caption text-copy">{step.description}</span>
            </span>
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-subdued transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
    </section>
  )
}
