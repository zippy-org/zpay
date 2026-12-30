'use client'

import { useState } from 'react'
import { CopyButton } from '@/components/shared/crypto'
import { cn } from '@/lib/utils'

/** Dark code panel with optional language tabs and a copy button (Stripe docs style). */
export const CodeBlock = ({ tabs, className, maxHeight }: { tabs: Array<{ label: string; code: string }>; className?: string; maxHeight?: number }) => {
  const [active, setActive] = useState(0)
  const current = tabs[active] ?? tabs[0]!
  return (
    <div className={cn('overflow-hidden rounded-lg bg-[#1a1f36] text-[#e3e8ee]', className)}>
      <div className="flex items-center justify-between border-b border-white/10 px-3">
        <div className="flex gap-3">
          {tabs.map((tab, index) => (
            <button key={tab.label} type="button" onClick={() => setActive(index)} className={cn('-mb-px border-b-2 py-2 text-caption font-semibold', index === active ? 'border-[#7a73ff] text-white' : 'border-transparent text-white/50 hover:text-white/80')}>
              {tab.label}
            </button>
          ))}
        </div>
        <CopyButton value={current.code} label="Copy code" className="text-white/60 hover:bg-white/10 hover:text-white" />
      </div>
      <pre className="overflow-auto p-4 font-ui-mono text-[12.5px] leading-5" style={{ maxHeight }}>
        <code>{current.code}</code>
      </pre>
    </div>
  )
}

/** One-time secret display: shown right after creation/rotation, never again. */
export const SecretBox = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-col gap-1.5">
    <span className="text-caption font-semibold text-ink">{label}</span>
    <div className="flex min-w-0 items-center gap-2 rounded-md bg-surface-subdued px-3 py-2 shadow-[0_0_0_1px_var(--border)]">
      <code className="min-w-0 flex-1 break-all font-ui-mono text-body text-ink">{value}</code>
      <CopyButton value={value} label={`Copy ${label}`} />
    </div>
  </div>
)
