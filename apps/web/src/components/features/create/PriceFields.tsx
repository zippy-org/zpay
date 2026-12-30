'use client'

import { Field, FormGrid, Segmented, SimpleSelect } from '@/components/shared/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { CURRENCIES } from './CreateInvoiceDialog'

export type PriceDraft = { type: 'one_time' | 'recurring'; amount: string; currency: string; interval: 'day' | 'week' | 'month' | 'year'; intervalCount: string; trialDays: string; customAmount: boolean; minimum: string }

export const emptyPrice = (currency = 'USD'): PriceDraft => ({ type: 'one_time', amount: '', currency, interval: 'month', intervalCount: '1', trialDays: '0', customAmount: false, minimum: '' })

export const priceDraftToInput = (draft: PriceDraft) => ({
  currency: draft.currency,
  type: draft.type,
  unitAmount: draft.customAmount ? null : draft.amount,
  customUnitAmount: draft.customAmount ? { minimum: draft.minimum || undefined } : null,
  interval: draft.type === 'recurring' ? draft.interval : undefined,
  intervalCount: draft.type === 'recurring' ? Number(draft.intervalCount || 1) : undefined,
  trialDays: draft.type === 'recurring' ? Number(draft.trialDays || 0) : undefined,
})

/** Pricing block shared by product creation and "add a price". */
export const PriceFields = ({ value, onChange }: { value: PriceDraft; onChange: (value: PriceDraft) => void }) => {
  const set = (patch: Partial<PriceDraft>) => onChange({ ...value, ...patch })
  return (
    <div className="flex flex-col gap-4">
      <Segmented value={value.type} onChange={type => set({ type, customAmount: type === 'recurring' ? false : value.customAmount })} options={[{ value: 'one_time', label: 'One-off' }, { value: 'recurring', label: 'Recurring' }]} />
      {value.type === 'one_time' && (
        <label className="flex items-center gap-2 text-body text-ink">
          <Switch checked={value.customAmount} onCheckedChange={checked => set({ customAmount: checked })} />
          Customers choose what to pay (donations, tips)
        </label>
      )}
      <FormGrid>
        {value.customAmount ? (
          <Field label="Minimum amount" optional>
            <Input inputMode="decimal" value={value.minimum} onChange={event => set({ minimum: event.target.value.replace(',', '.') })} placeholder="1.00" />
          </Field>
        ) : (
          <Field label="Amount">
            <Input inputMode="decimal" value={value.amount} onChange={event => set({ amount: event.target.value.replace(',', '.') })} placeholder="0.00" />
          </Field>
        )}
        <Field label="Currency">
          <SimpleSelect value={value.currency} onChange={currency => set({ currency })} options={[...CURRENCIES, 'BTC', 'ETH', 'USDT', 'USDC'].map(code => ({ value: code, label: code }))} />
        </Field>
      </FormGrid>
      {value.type === 'recurring' && (
        <FormGrid>
          <Field label="Billing period">
            <div className="flex gap-2">
              <Input className="w-16" inputMode="numeric" value={value.intervalCount} onChange={event => set({ intervalCount: event.target.value.replace(/\D/g, '') })} />
              <SimpleSelect value={value.interval} onChange={interval => set({ interval: interval as PriceDraft['interval'] })} options={[{ value: 'day', label: 'day(s)' }, { value: 'week', label: 'week(s)' }, { value: 'month', label: 'month(s)' }, { value: 'year', label: 'year(s)' }]} />
            </div>
          </Field>
          <Field label="Free trial" hint="Days before the first payment.">
            <Input inputMode="numeric" value={value.trialDays} onChange={event => set({ trialDays: event.target.value.replace(/\D/g, '') })} />
          </Field>
        </FormGrid>
      )}
    </div>
  )
}
