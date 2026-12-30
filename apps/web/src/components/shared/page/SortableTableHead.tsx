'use client'

import { cn } from '@/lib/utils'
import { TableHead } from '@/components/ui/table'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'

export type SortDirection = 'asc' | 'desc'
export type SortState<K extends string> = { key: K; direction: SortDirection }

type Props<K extends string> = {
  sortKey: K
  sort: SortState<K> | null
  onSortChange: (sort: SortState<K> | null) => void
  /** Direction applied on the first click (e.g. "desc" for counts and dates). */
  defaultDirection?: SortDirection
  align?: 'left' | 'right'
  className?: string
  children: React.ReactNode
}

/** Clickable column header: first click sorts, second flips, third resets. */
export const SortableTableHead = <K extends string>({
  sortKey,
  sort,
  onSortChange,
  defaultDirection = 'asc',
  align = 'left',
  className,
  children,
}: Props<K>) => {
  const active = sort?.key === sortKey
  const direction = active ? sort.direction : null
  const Icon =
    direction === 'asc'
      ? ArrowUp
      : direction === 'desc'
        ? ArrowDown
        : ChevronsUpDown

  const handleClick = () => {
    if (!active)
      return onSortChange({ key: sortKey, direction: defaultDirection })
    if (sort.direction === defaultDirection)
      return onSortChange({
        key: sortKey,
        direction: defaultDirection === 'asc' ? 'desc' : 'asc',
      })
    onSortChange(null)
  }

  return (
    <TableHead
      aria-sort={
        direction === 'asc'
          ? 'ascending'
          : direction === 'desc'
            ? 'descending'
            : 'none'
      }
      className={cn(align === 'right' && 'text-right', className)}
    >
      <button
        type="button"
        onClick={handleClick}
        className={cn(
          'group -mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-surface-hover hover:text-ink',
          align === 'right' && 'flex-row-reverse',
          active && 'text-ink',
        )}
      >
        {children}
        <Icon
          className={cn(
            'h-3 w-3 shrink-0',
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-60',
          )}
          strokeWidth={2}
        />
      </button>
    </TableHead>
  )
}
