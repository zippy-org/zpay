'use client'

import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Field, FormGrid, Segmented, SimpleSelect } from '@/components/shared/form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'
import { CURRENCIES } from './CreateInvoiceDialog'

export const CreateCouponDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'percent' | 'amount'>('percent')
  const [percent, setPercent] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('USD')
  const [duration, setDuration] = useState<'once' | 'repeating' | 'forever'>('once')
  const [cycles, setCycles] = useState('3')
  const [maxRedemptions, setMaxRedemptions] = useState('')
  const [code, setCode] = useState('')
  const createCode = api.catalog.createPromotionCode.useMutation()
  const create = api.catalog.createCoupon.useMutation({
    onSuccess: async coupon => {
      if (code) await createCode.mutateAsync({ couponId: coupon.id, code })
      await utils.catalog.coupons.invalidate()
      toast.success(code ? `Coupon created with code ${code.toUpperCase()}` : 'Coupon created')
      onOpenChange(false)
      setName('')
      setPercent('')
      setAmount('')
      setCode('')
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Create a coupon</DialogTitle>
          <DialogDescription>Discounts apply to checkout sessions, payment links (with promotion codes enabled) and subscriptions.</DialogDescription>
        </DialogHeader>
        <form
          id="create-coupon"
          className="flex flex-col gap-4"
          onSubmit={event => {
            event.preventDefault()
            create.mutate({ name, percentOff: kind === 'percent' ? Number(percent) : null, amountOff: kind === 'amount' ? amount : null, currency: kind === 'amount' ? currency : null, duration, durationInCycles: duration === 'repeating' ? Number(cycles) : null, maxRedemptions: maxRedemptions ? Number(maxRedemptions) : null })
          }}
        >
          <Field label="Name" hint="Shown to customers on the checkout.">
            <Input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="Black Friday" />
          </Field>
          <Segmented value={kind} onChange={setKind} options={[{ value: 'percent', label: 'Percentage' }, { value: 'amount', label: 'Fixed amount' }]} />
          {kind === 'percent' ? (
            <Field label="Percentage off">
              <Input inputMode="decimal" value={percent} onChange={event => setPercent(event.target.value)} placeholder="20" />
            </Field>
          ) : (
            <FormGrid>
              <Field label="Amount off">
                <Input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value.replace(',', '.'))} />
              </Field>
              <Field label="Currency">
                <SimpleSelect value={currency} onChange={setCurrency} options={CURRENCIES.map(code => ({ value: code, label: code }))} />
              </Field>
            </FormGrid>
          )}
          <FormGrid>
            <Field label="Duration" hint="For subscriptions.">
              <SimpleSelect value={duration} onChange={value => setDuration(value as typeof duration)} options={[{ value: 'once', label: 'Once' }, { value: 'repeating', label: 'Multiple periods' }, { value: 'forever', label: 'Forever' }]} />
            </Field>
            {duration === 'repeating' ? (
              <Field label="Number of periods">
                <Input inputMode="numeric" value={cycles} onChange={event => setCycles(event.target.value.replace(/\D/g, ''))} />
              </Field>
            ) : (
              <Field label="Max redemptions" optional>
                <Input inputMode="numeric" value={maxRedemptions} onChange={event => setMaxRedemptions(event.target.value.replace(/\D/g, ''))} />
              </Field>
            )}
          </FormGrid>
          <Field label="Promotion code" optional hint="Customers type this code at checkout.">
            <Input value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))} placeholder="BLACKFRIDAY" />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="create-coupon" disabled={(kind === 'percent' ? !percent : !amount) || create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}Create coupon
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
