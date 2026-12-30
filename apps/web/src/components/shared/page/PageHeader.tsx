import { cn } from '@/lib/utils'
import Link from 'next/link'
import { ReactNode } from 'react'

type Props = {
  title: ReactNode
  /** Small accent link above the title ("Transactions", "Settings"…). */
  breadcrumb?: { label: string; href: string }
  /** Inline content after the title: status badge, currency, etc. */
  titleAdornment?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  /** Rendered under the title row, e.g. <PageTabs/>. */
  tabs?: ReactNode
  className?: string
}

/** Page title block — 28px bold title, optional breadcrumb, actions on the right. */
export const PageHeader: React.FC<Props> = ({
  title,
  breadcrumb,
  titleAdornment,
  description,
  actions,
  tabs,
  className,
}) => (
  <header className={cn('mb-6 pt-2', className)}>
    {breadcrumb && (
      <Link
        href={breadcrumb.href}
        className="mb-0.5 inline-block text-body font-semibold text-primary hover:text-primary-hover"
      >
        {breadcrumb.label}
      </Link>
    )}
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-[320px]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <h1 className="min-w-0 truncate text-display font-bold text-ink">
            {title}
          </h1>
          {titleAdornment}
        </div>
        {description && (
          <div className="mt-1 max-w-3xl text-body text-subdued">
            {description}
          </div>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 pt-1">
          {actions}
        </div>
      )}
    </div>
    {tabs && <div className="mt-3">{tabs}</div>}
  </header>
)
