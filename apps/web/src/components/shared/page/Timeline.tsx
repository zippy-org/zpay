import { cn } from '@/lib/utils'
import { ReactNode } from 'react'

export type TimelineItem = {
  id: string
  title: ReactNode
  description?: ReactNode
  timestamp?: ReactNode
  /** First/most recent event gets the filled accent dot. */
  tone?: 'accent' | 'neutral' | 'success' | 'danger'
}

const DOT_TONES = {
  accent: 'border-primary bg-primary shadow-[0_0_0_3px_rgba(133,68,250,0.2)]',
  success: 'border-status-success-fg bg-status-success-fg',
  danger: 'border-destructive bg-destructive',
  neutral: 'border-[#a3acba] bg-white',
}

/** Vertical activity feed (Stripe "Recent activity"). */
export const Timeline: React.FC<{ items: TimelineItem[]; className?: string }> = ({
  items,
  className,
}) => (
  <ol className={cn('flex flex-col', className)}>
    {items.map((item, index) => (
      <li key={item.id} className="relative flex gap-3 pb-3 last:pb-0">
        {index < items.length - 1 && (
          <span className="absolute left-[4.5px] top-4 h-[calc(100%-10px)] w-px bg-border-strong" />
        )}
        <span
          className={cn(
            'relative mt-[5px] h-2.5 w-2.5 shrink-0 rounded-full border',
            DOT_TONES[item.tone ?? (index === 0 ? 'accent' : 'neutral')],
          )}
        />
        <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-4 gap-y-0.5 border-b border-border pb-3 group-last:border-0">
          <div className="min-w-0">
            <div className="text-body font-semibold text-ink">{item.title}</div>
            {item.description && (
              <div className="text-body text-copy">{item.description}</div>
            )}
          </div>
          {item.timestamp && (
            <div className="shrink-0 text-body text-secondary-text">
              {item.timestamp}
            </div>
          )}
        </div>
      </li>
    ))}
  </ol>
)
