/* eslint-disable @next/next/no-img-element */
import type { CSSProperties } from 'react'

/**
 * "Powered by [icon] ZPay" — the one footer credit used on every hosted page.
 * Spacing comes from its own inline-flex gap, so it is identical whether the
 * parent is a flex container (where whitespace collapses) or plain text.
 */
export const PoweredBy = ({ label, nameClassName, className, style }: { label: string; nameClassName?: string; className?: string; style?: CSSProperties }) => (
  <span className={className} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap', ...style }}>
    <span>{label}</span>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <img src="/brand/zpay-favicon.svg" alt="" aria-hidden width={14} height={14} style={{ display: 'block', flexShrink: 0 }} />
      <strong className={nameClassName}>ZPay</strong>
    </span>
  </span>
)
