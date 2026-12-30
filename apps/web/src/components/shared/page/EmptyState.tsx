import { cn } from '@/lib/utils'
import { ReactNode } from 'react'

type Props = {
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}

/** Centered empty state: icon tile, bold title, one line of help, action. */
export const EmptyState: React.FC<Props> = ({
  icon,
  title,
  description,
  action,
  className,
}) => (
  <div
    className={cn(
      'flex flex-col items-start justify-center px-4 py-16 sm:items-center',
      className,
    )}
  >
    <div className="flex max-w-[380px] flex-col items-start">
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-md bg-surface-subdued text-secondary-text [&_svg]:h-5 [&_svg]:w-5">
          {icon}
        </div>
      )}
      <h3 className="text-lead font-bold text-ink">{title}</h3>
      {description && (
        <p className="mt-0.5 text-body text-copy">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  </div>
)
