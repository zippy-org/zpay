import { formatMoney } from '@/components/shared/page'

/** "/ month", "/ 3 months". */
export const intervalLabel = (interval: string | null | undefined, count = 1) => (interval ? `/ ${count > 1 ? `${count} ` : ''}${interval}${count > 1 ? 's' : ''}` : '')

/** "$19.00 / month", "$5.00 / 3 months", "Customer chooses". */
export const priceLabel = (price: { unit_amount: string | null; currency: string; recurring: { interval: string | null; interval_count: number } | null }) => {
  const amount = price.unit_amount ? formatMoney(price.unit_amount, price.currency) : 'Customer chooses'
  if (!price.recurring) return amount
  return `${amount} ${intervalLabel(price.recurring.interval, price.recurring.interval_count)}`
}
