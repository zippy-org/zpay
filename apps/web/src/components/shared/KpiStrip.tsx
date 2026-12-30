import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Row of compact key figures above a list (Stripe "Subscriptions" summary). */
export const KpiStrip = ({ items, className }: { items: Array<{ label: string; value: ReactNode; hint?: ReactNode; tone?: 'warning' | 'default' }>; className?: string }) => (
  <div className={cn('mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-border shadow-[0_0_0_1px_var(--border)] md:grid-cols-4', className)}>
    {items.map(item => (
      <div key={item.label} className="flex flex-col gap-0.5 bg-white px-4 py-3">
        <span className="text-caption text-subdued">{item.label}</span>
        <span className={cn('text-heading font-bold tabular-nums', item.tone === 'warning' ? 'text-status-warning-fg' : 'text-ink')}>{item.value}</span>
        {item.hint && <span className="text-caption text-secondary-text">{item.hint}</span>}
      </div>
    ))}
  </div>
)
