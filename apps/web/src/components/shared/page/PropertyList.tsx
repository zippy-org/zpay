import { cn } from '@/lib/utils'
import { ReactNode } from 'react'

type PropertyProps = {
  label: ReactNode
  children: ReactNode
  className?: string
}

/** Vertical label/value pair for the Details rail. */
export const Property: React.FC<PropertyProps> = ({
  label,
  children,
  className,
}) => (
  <div className={cn('flex flex-col gap-0.5', className)}>
    <dt className="text-body font-bold text-ink">{label}</dt>
    <dd className="min-w-0 break-words text-body text-copy">{children}</dd>
  </div>
)

export const PropertyList: React.FC<{
  children: ReactNode
  className?: string
}> = ({ children, className }) => (
  <dl className={cn('flex flex-col gap-4', className)}>{children}</dl>
)

type RowProps = {
  label: ReactNode
  children: ReactNode
  className?: string
}

/** Horizontal label/value row (Stripe "Summary" tables, settings rows). */
export const PropertyRow: React.FC<RowProps> = ({
  label,
  children,
  className,
}) => (
  <div
    className={cn(
      'grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6',
      className,
    )}
  >
    <dt className="text-body text-subdued">{label}</dt>
    <dd className="min-w-0 break-words text-body text-ink">{children}</dd>
  </div>
)
