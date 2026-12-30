'use client'

import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { formatNumber } from './format'

type Props = {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  /** When set, the results label opens a "rows per page" menu. */
  onPageSizeChange?: (pageSize: number) => void
  pageSizeOptions?: number[]
  className?: string
}

/** Sentinel page size meaning "show every row". */
export const ALL_ROWS = Number.MAX_SAFE_INTEGER

/** "‹ › 1–20 of 1,184 results" footer under Stripe lists. */
export const TablePagination: React.FC<Props> = ({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [20, 50, 100, ALL_ROWS],
  className,
}) => {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const start = total === 0 ? 0 : page * pageSize + 1
  const end = Math.min(total, (page + 1) * pageSize)
  const buttonClassName =
    'inline-flex h-6 w-6 items-center justify-center rounded-md text-secondary-text hover:bg-surface-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40'

  const label = `${formatNumber(start)}–${formatNumber(end)} of ${formatNumber(total)} results`

  return (
    <div className={cn('flex items-center gap-2 pt-3', className)}>
      <button
        type="button"
        aria-label="Previous page"
        className={buttonClassName}
        disabled={page <= 0}
        onClick={() => onPageChange(page - 1)}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label="Next page"
        className={buttonClassName}
        disabled={page >= pageCount - 1}
        onClick={() => onPageChange(page + 1)}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
      {onPageSizeChange ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="ml-1 inline-flex items-center gap-1 rounded px-1 text-caption text-secondary-text tabular-nums hover:bg-surface-hover hover:text-ink"
            >
              {label}
              <ChevronDown className="h-3 w-3" strokeWidth={2} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44">
            <DropdownMenuLabel>Rows per page</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={String(pageSize)}
              onValueChange={value => {
                onPageSizeChange(Number(value))
                onPageChange(0)
              }}
            >
              {pageSizeOptions.map(option => (
                <DropdownMenuRadioItem key={option} value={String(option)}>
                  {option === ALL_ROWS ? 'All' : formatNumber(option)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <span className="ml-1 text-caption text-secondary-text tabular-nums">
          {label}
        </span>
      )}
    </div>
  )
}
