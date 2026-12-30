'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'

export const CursorPager = ({ page, hasMore, onPrevious, onNext, count }: { page: number; hasMore: boolean; onPrevious: () => void; onNext: () => void; count: number }) => {
  const button = 'inline-flex h-6 w-6 items-center justify-center rounded-md text-secondary-text hover:bg-surface-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40'
  return (
    <div className="flex items-center gap-2 pt-3">
      <button type="button" aria-label="Previous page" className={button} disabled={page === 0} onClick={onPrevious}>
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button type="button" aria-label="Next page" className={button} disabled={!hasMore} onClick={onNext}>
        <ChevronRight className="h-4 w-4" />
      </button>
      <span className="ml-1 text-caption text-secondary-text tabular-nums">
        Page {page + 1} · {count} results{hasMore ? ' shown' : ''}
      </span>
    </div>
  )
}
