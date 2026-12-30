'use client'

import { cn } from '@/lib/utils'
import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

/** Monospace identifier with a copy button (pi_3UJs…). */
export const CopyableId: React.FC<{
  value: string
  display?: string
  className?: string
}> = ({ value, display, className }) => {
  const [isCopied, setIsCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setIsCopied(true)
      toast.success('Copied to clipboard')
      setTimeout(() => setIsCopied(false), 1500)
    } catch {
      toast.error('Could not copy')
    }
  }

  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1', className)}>
      <span className="truncate font-ui-mono text-[13px] text-ink">
        {display ?? value}
      </span>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy"
        className="shrink-0 rounded p-0.5 text-subdued hover:bg-surface-hover hover:text-ink"
      >
        {isCopied ? (
          <Check className="h-3.5 w-3.5 text-status-success-fg" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>
    </span>
  )
}
