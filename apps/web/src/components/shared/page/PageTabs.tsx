'use client'

import { cn } from '@/lib/utils'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

type TabItem = {
  label: string
  /** Link tab when set; otherwise a button driven by value/onChange. */
  href?: string
  value?: string
  count?: number
}

type Props = {
  items: TabItem[]
  value?: string
  onChange?: (value: string) => void
  className?: string
}

/** Underlined page tabs (Payments · Payouts · …). */
export const PageTabs: React.FC<Props> = ({
  items,
  value,
  onChange,
  className,
}) => {
  const pathname = usePathname()
  // Link tabs: the longest href that prefixes the path wins, so nested pages keep their tab active.
  const activeHref = items
    .filter(item => item.href && (pathname === item.href || pathname.startsWith(`${item.href}/`)))
    .sort((a, b) => b.href!.length - a.href!.length)[0]?.href

  return (
    <div
      role="tablist"
      className={cn(
        'flex items-end gap-5 overflow-x-auto border-b border-border',
        className,
      )}
    >
      {items.map(item => {
        const isActive = item.href ? item.href === activeHref : item.value === value
        const content = (
          <>
            {item.label}
            {item.count !== undefined && (
              <span className="ml-1.5 rounded bg-status-neutral-bg px-1 text-2xs font-semibold text-status-neutral-fg">
                {item.count}
              </span>
            )}
          </>
        )
        const className = cn(
          '-mb-px inline-flex shrink-0 items-center whitespace-nowrap border-b-2 pb-2 pt-1 text-body font-semibold transition-colors',
          isActive
            ? 'border-ink text-ink'
            : 'border-transparent text-secondary-text hover:text-ink',
        )
        return item.href ? (
          <Link
            key={item.href}
            href={item.href}
            role="tab"
            aria-selected={isActive}
            className={className}
          >
            {content}
          </Link>
        ) : (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={className}
            onClick={() => item.value && onChange?.(item.value)}
          >
            {content}
          </button>
        )
      })}
    </div>
  )
}
