'use client'

import { cn } from '@/lib/utils'
import { ChevronDown, CirclePlus, CircleX } from 'lucide-react'
import { forwardRef, ReactNode } from 'react'

type Props = {
  label: string
  /** Current value; when empty the pill shows a "+" and the label only. */
  value?: ReactNode
  onClear?: () => void
  className?: string
} & React.ButtonHTMLAttributes<HTMLButtonElement>

/**
 * Dashed filter pill ("Date range | Last 7 days ▾"). Use it as the trigger of
 * a DropdownMenu/Popover.
 */
export const FilterPill = forwardRef<HTMLButtonElement, Props>(
  ({ label, value, onClear, className, ...buttonProps }, ref) => {
    const hasValue = value !== undefined && value !== null && value !== ''
    return (
      <span
        className={cn(
          'inline-flex h-6 items-center rounded-full text-caption font-semibold',
          hasValue
            ? 'shadow-[0_0_0_1px_var(--input)]'
            : 'border border-dashed border-border-strong',
          className,
        )}
      >
        {hasValue && onClear ? (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onClick={onClear}
            className="ml-1.5 inline-flex text-subdued hover:text-ink"
          >
            <CircleX className="h-3.5 w-3.5" />
          </button>
        ) : (
          !hasValue && (
            <CirclePlus className="ml-1.5 h-3.5 w-3.5 text-subdued" />
          )
        )}
        <button
          ref={ref}
          type="button"
          className="inline-flex h-full items-center gap-1 px-1.5 pr-2 outline-none"
          {...buttonProps}
        >
          <span className="text-secondary-text">{label}</span>
          {hasValue && (
            <>
              <span className="h-3 w-px bg-border-strong" />
              <span className="text-primary">{value}</span>
              <ChevronDown className="h-3 w-3 text-primary" />
            </>
          )}
        </button>
      </span>
    )
  },
)
FilterPill.displayName = 'FilterPill'
