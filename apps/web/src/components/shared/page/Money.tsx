import { cn } from '@/lib/utils'
import { formatMoney } from './format'

type Props = {
  amount: number | string | null | undefined
  currency?: string | null
  /** Show the ISO code after the amount ("€19.00 EUR"), as in Stripe lists. */
  showCode?: boolean
  className?: string
  strong?: boolean
}

/** Amount + muted currency code. Accepts API decimal strings ("49.90"). */
export const Money: React.FC<Props> = ({ amount, currency, showCode = true, className, strong = true }) => (
  <span className={cn('whitespace-nowrap tabular-nums', className)}>
    <span className={cn(strong && 'font-semibold text-ink')}>{formatMoney(amount === null || amount === undefined ? 0 : Number(amount), currency ?? 'USD')}</span>
    {showCode && <span className="ml-1 font-normal text-secondary-text">{(currency ?? 'USD').toUpperCase()}</span>}
  </span>
)
