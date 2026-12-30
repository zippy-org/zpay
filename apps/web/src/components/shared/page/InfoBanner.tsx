'use client'

import { cn } from '@/lib/utils'
import { Lightbulb, X } from 'lucide-react'
import { ReactNode, useEffect, useState } from 'react'

type Props = {
  children: ReactNode
  icon?: ReactNode
  action?: ReactNode
  /** When set, dismissal is remembered in localStorage under this key. */
  dismissKey?: string
  tone?: 'neutral' | 'info' | 'warning' | 'danger' | 'success'
  className?: string
}

const TONES = {
  neutral: 'bg-surface-subdued text-copy',
  info: 'bg-status-info-bg text-status-info-fg',
  warning: 'bg-status-warning-bg text-status-warning-fg',
  danger: 'bg-status-danger-bg text-status-danger-fg',
  success: 'bg-status-success-bg text-status-success-fg',
} as const

/** Full-width tip/notice strip (Stripe's grey banners under page titles). */
export const InfoBanner: React.FC<Props> = ({
  children,
  icon,
  action,
  dismissKey,
  tone = 'neutral',
  className,
}) => {
  const [isDismissed, setIsDismissed] = useState(false)

  useEffect(() => {
    if (!dismissKey) return
    try {
      setIsDismissed(window.localStorage.getItem(`zp:banner:${dismissKey}`) === '1')
    } catch {}
  }, [dismissKey])

  if (isDismissed) return null

  const dismiss = () => {
    setIsDismissed(true)
    try {
      if (dismissKey) window.localStorage.setItem(`zp:banner:${dismissKey}`, '1')
    } catch {}
  }

  return (
    <div
      className={cn(
        'mb-6 flex min-h-[52px] items-center gap-3 rounded-md px-4 py-3 text-body',
        TONES[tone],
        className,
      )}
    >
      <span className="shrink-0 [&_svg]:h-4 [&_svg]:w-4">
        {icon ?? <Lightbulb className="text-secondary-text" strokeWidth={1.75} />}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0 font-semibold">{action}</div>}
      {dismissKey && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={dismiss}
          className="shrink-0 rounded p-0.5 text-subdued hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
