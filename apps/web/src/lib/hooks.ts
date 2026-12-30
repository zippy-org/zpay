'use client'

import { useCallback, useEffect, useState } from 'react'

/** Cursor pagination with a back stack (Stripe-like ‹ › controls). */
export const useCursorPages = (resetKey: string) => {
  const [stack, setStack] = useState<Array<string | null>>([null])
  useEffect(() => setStack([null]), [resetKey])
  const cursor = stack[stack.length - 1] ?? null
  const next = useCallback((nextCursor: string | null | undefined) => nextCursor && setStack(current => [...current, nextCursor]), [])
  const previous = useCallback(() => setStack(current => (current.length > 1 ? current.slice(0, -1) : current)), [])
  return { cursor, page: stack.length - 1, next, previous }
}

export const useDebounced = <T,>(value: T, delay = 250) => {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

export const downloadFile = (filename: string, content: string, type = 'text/csv') => {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
