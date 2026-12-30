'use client'

import { cn } from '@/lib/utils'

export type FilterChipOption<T extends string> = {
  label: string
  value: T
  count?: number
}

type Props<T extends string> = {
  options: FilterChipOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

/** Quick status filters above a list (All · Succeeded · Refunded · …). */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  className,
}: Props<T>) {
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {options.map(option => {
        const isActive = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-md bg-white px-3 text-body font-semibold text-ink transition-shadow',
              isActive
                ? 'shadow-[0_0_0_2px_var(--foreground)]'
                : 'shadow-[0_0_0_1px_var(--border)] hover:shadow-[0_0_0_1px_var(--input)]',
            )}
          >
            {option.label}
            {option.count !== undefined && (
              <span
                className={cn(
                  'tabular-nums text-caption font-medium',
                  isActive ? 'text-secondary-text' : 'text-subdued',
                )}
              >
                {option.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
