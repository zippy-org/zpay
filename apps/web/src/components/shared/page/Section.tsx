import { cn } from '@/lib/utils'
import { ReactNode } from 'react'

type Props = {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  /** 'lg' = 20px section heading (default), 'md' = 16px sub-section. */
  size?: 'lg' | 'md'
  children?: ReactNode
  className?: string
  id?: string
}

/** Titled page section (Recent activity, Payment breakdown, …). */
export const Section: React.FC<Props> = ({
  title,
  description,
  actions,
  size = 'lg',
  children,
  className,
  id,
}) => (
  <section id={id} className={cn('mb-10 scroll-mt-20', className)}>
    {(title || actions) && (
      <div
        className={cn(
          'flex flex-wrap items-end justify-between gap-3',
          size === 'lg' ? 'mb-3' : 'mb-2',
        )}
      >
        <div className="min-w-0">
          {title && (
            <h2
              className={cn(
                'font-bold text-ink',
                size === 'lg' ? 'text-heading' : 'text-lead',
              )}
            >
              {title}
            </h2>
          )}
          {description && (
            <p className="mt-0.5 text-body text-subdued">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        )}
      </div>
    )}
    {children}
  </section>
)
