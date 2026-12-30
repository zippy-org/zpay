import { cn } from '@/lib/utils'
import { Info } from 'lucide-react'
import Link from 'next/link'
import { ReactNode } from 'react'

type Props = {
  title: string
  hint?: string
  value?: ReactNode
  /** Secondary line under the value ("€0.00 previous period"). */
  caption?: ReactNode
  /** Change vs previous period, already formatted ("+12.4%"). */
  delta?: { label: string; tone: 'up' | 'down' | 'flat' }
  actions?: ReactNode
  footer?: { label: ReactNode; href?: string; linkLabel?: string }
  children?: ReactNode
  className?: string
}

/** White card used inside <OverviewGrid/> ("Gross volume", "Net volume"…). */
export const MetricCard: React.FC<Props> = ({
  title,
  hint,
  value,
  caption,
  delta,
  actions,
  footer,
  children,
  className,
}) => (
  <div
    className={cn(
      'flex min-h-[200px] flex-col rounded-lg bg-white p-5 shadow-[0_0_0_1px_rgba(64,68,82,0.08),0_1px_2px_rgba(0,0,0,0.04)]',
      className,
    )}
  >
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-1">
          <h3 className="text-body font-semibold text-ink">{title}</h3>
          {hint && (
            <span title={hint} className="text-subdued">
              <Info className="h-3.5 w-3.5" />
            </span>
          )}
          {delta && (
            <span
              className={cn(
                'ml-1 rounded px-1 text-caption font-semibold tabular-nums',
                delta.tone === 'up' && 'bg-status-success-bg text-status-success-fg',
                delta.tone === 'down' && 'bg-status-danger-bg text-status-danger-fg',
                delta.tone === 'flat' && 'bg-status-neutral-bg text-status-neutral-fg',
              )}
            >
              {delta.label}
            </span>
          )}
        </div>
        {value !== undefined && (
          <div className="mt-1 text-heading font-bold text-ink tabular-nums">
            {value}
          </div>
        )}
        {caption && (
          <div className="text-body text-subdued tabular-nums">{caption}</div>
        )}
      </div>
      {actions && <div className="flex shrink-0 gap-1">{actions}</div>}
    </div>
    {children && <div className="mt-4 min-h-0 flex-1">{children}</div>}
    {footer && (
      <div className="mt-4 flex items-center justify-between text-caption text-subdued">
        <span>{footer.label}</span>
        {footer.href && (
          <Link
            href={footer.href}
            className="font-medium text-secondary-text hover:text-primary"
          >
            {footer.linkLabel ?? 'View all'}
          </Link>
        )}
      </div>
    )}
  </div>
)

/** Light grey tray holding MetricCards ("Your overview"). */
export const OverviewGrid: React.FC<{
  children: ReactNode
  className?: string
}> = ({ children, className }) => (
  <div
    className={cn(
      'grid grid-cols-1 gap-2 rounded-xl bg-surface-subdued p-2 md:grid-cols-2 xl:grid-cols-3',
      className,
    )}
  >
    {children}
  </div>
)
