/* eslint-disable @next/next/no-img-element */
import { cn } from '@/lib/utils'

/**
 * ZPay app tile from the Zippy brand kit (apps/zpay). Files are used as-is, never redrawn:
 * under 48 px the kit's favicon variant (bigger Z, no reflections) stays legible.
 */
export const BrandMark = ({ size = 24, className }: { size?: number; className?: string }) => (
  <img src={size < 48 ? '/brand/zpay-favicon.svg' : '/brand/zpay-icon.svg'} alt="" aria-hidden width={size} height={size} className={cn('shrink-0 select-none', className)} draggable={false} />
)

/** Icon + vectorized "ZPay" lockup (ink on light backgrounds, white on dark ones). */
export const Wordmark = ({ size = 28, tone = 'ink', className }: { size?: number; tone?: 'ink' | 'white'; className?: string }) => (
  <img src={`/brand/zpay-lockup-${tone}.svg`} alt="ZPay" height={size} width={Math.round((size * 357) / 120)} className={cn('shrink-0 select-none', className)} draggable={false} />
)
