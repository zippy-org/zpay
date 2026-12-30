'use client'

import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Field, FormGrid, SimpleSelect } from '@/components/shared/form'
import { formatMoney } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'

export const CreateSubscriptionDialog = ({ open, onOpenChange, defaults }: { open: boolean; onOpenChange: (open: boolean) => void; defaults?: { customerId?: string } }) => {
  const router = useRouter()
  const utils = api.useUtils()
  const [customerQuery, setCustomerQuery] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [priceId, setPriceId] = useState('')
  const [trialDays, setTrialDays] = useState('')
  const [couponId, setCouponId] = useState('')
  const [collection, setCollection] = useState<'charge_balance_then_invoice' | 'send_invoice'>('charge_balance_then_invoice')
  useEffect(() => {
    if (open) setCustomerId(defaults?.customerId ?? '')
  }, [open, defaults?.customerId])
  const customers = api.customers.list.useQuery({ query: customerQuery || undefined }, { enabled: open })
  const prices = api.catalog.prices.useQuery({ type: 'recurring', active: true }, { enabled: open })
  const coupons = api.catalog.coupons.useQuery(undefined, { enabled: open })
  const create = api.subscriptions.create.useMutation({
    onSuccess: async subscription => {
      await utils.subscriptions.invalidate()
      toast.success(subscription.status === 'trialing' ? 'Trial started' : 'Subscription created — the first invoice was emailed')
      onOpenChange(false)
      router.push(`/dashboard/subscriptions/${subscription.id}`)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>New subscription</DialogTitle>
          <DialogDescription>Renewals are charged automatically from the customer's prepaid balance; otherwise an invoice is emailed before each period.</DialogDescription>
        </DialogHeader>
        <form id="create-subscription" className="flex flex-col gap-4" onSubmit={event => (event.preventDefault(), create.mutate({ customerId, priceId, trialDays: trialDays ? Number(trialDays) : undefined, couponId: couponId || undefined, collectionMethod: collection }))}>
          <Field label="Customer">
            <div className="flex flex-col gap-2">
              <Input placeholder="Search by email or name" value={customerQuery} onChange={event => setCustomerQuery(event.target.value)} />
              <SimpleSelect value={customerId} onChange={setCustomerId} placeholder="Select a customer" options={(customers.data?.data ?? []).map(customer => ({ value: customer.id, label: customer.name ? `${customer.name} · ${customer.email ?? ''}` : (customer.email ?? customer.id) }))} />
            </div>
          </Field>
          <Field label="Plan" hint={!prices.data?.length ? 'Create a product with a recurring price first.' : undefined}>
            <SimpleSelect value={priceId} onChange={setPriceId} placeholder="Select a recurring price" options={(prices.data ?? []).map(price => ({ value: price.id, label: `${price.product_name} · ${formatMoney(price.unit_amount, price.currency)} / ${price.recurring?.interval_count && price.recurring.interval_count > 1 ? `${price.recurring.interval_count} ` : ''}${price.recurring?.interval}` }))} />
          </Field>
          <FormGrid>
            <Field label="Trial days" optional>
              <Input inputMode="numeric" value={trialDays} onChange={event => setTrialDays(event.target.value.replace(/\D/g, ''))} placeholder="From the price" />
            </Field>
            <Field label="Coupon" optional>
              <SimpleSelect value={couponId} onChange={setCouponId} placeholder="None" options={(coupons.data ?? []).filter(coupon => coupon.valid).map(coupon => ({ value: coupon.id, label: coupon.name }))} />
            </Field>
          </FormGrid>
          <Field label="Collection">
            <SimpleSelect
              value={collection}
              onChange={value => setCollection(value as typeof collection)}
              options={[
                { value: 'charge_balance_then_invoice', label: 'Charge the prepaid balance, then email an invoice' },
                { value: 'send_invoice', label: 'Always email an invoice' },
              ]}
            />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="create-subscription" disabled={!customerId || !priceId || create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}Create subscription
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
