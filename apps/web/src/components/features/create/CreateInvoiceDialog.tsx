'use client'

import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { AssetPicker } from '@/components/features/AssetPicker'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { Field, FormGrid, SimpleSelect } from '@/components/shared/form'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/trpc'

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'JPY', 'BRL', 'MXN', 'INR', 'SGD', 'AED', 'NGN', 'TRY', 'PLN', 'SEK', 'NOK', 'DKK', 'ZAR', 'KRW']
const CRYPTO_CURRENCIES = ['BTC', 'ETH', 'USDT', 'USDC']
const EXPIRATIONS = [
  { value: '30', label: '30 minutes' },
  { value: '60', label: '1 hour' },
  { value: '240', label: '4 hours' },
  { value: '1440', label: '24 hours' },
  { value: '10080', label: '7 days' },
  { value: '43200', label: '30 days' },
]

/** "Payment request": an invoice the merchant sends by link or email. */
export const CreateInvoiceDialog = ({ open, onOpenChange, defaults }: { open: boolean; onOpenChange: (open: boolean) => void; defaults?: { customerId?: string; customerEmail?: string } }) => {
  const router = useRouter()
  const utils = api.useUtils()
  const { store } = useDashboard()
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('USD')
  const [description, setDescription] = useState('')
  const [email, setEmail] = useState('')
  const [orderId, setOrderId] = useState('')
  const [expires, setExpires] = useState('1440')
  const [assets, setAssets] = useState<string[]>([])
  const [sendEmail, setSendEmail] = useState(true)
  useEffect(() => {
    if (open) {
      setCurrency(store?.defaultCurrency ?? 'USD')
      setEmail(defaults?.customerEmail ?? '')
    }
  }, [open, store?.defaultCurrency, defaults?.customerEmail])
  const create = api.payments.create.useMutation({
    onSuccess: async invoice => {
      await utils.payments.invalidate()
      toast.success('Payment request created', { description: sendEmail && invoice.customer_email ? `Emailed to ${invoice.customer_email}.` : 'Share the hosted link with your customer.' })
      onOpenChange(false)
      setAmount('')
      setDescription('')
      setOrderId('')
      router.push(`/dashboard/payments/${invoice.id}`)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>New payment request</DialogTitle>
          <DialogDescription>Creates a hosted invoice. Your customer picks a crypto and pays from any wallet or exchange.</DialogDescription>
        </DialogHeader>
        <form
          id="create-invoice"
          className="flex flex-col gap-4"
          onSubmit={event => {
            event.preventDefault()
            create.mutate({ amount, currency, description: description || undefined, customerEmail: email || undefined, sendEmail: Boolean(email) && sendEmail, customerId: defaults?.customerId, orderId: orderId || undefined, allowedAssets: assets, expiresInMinutes: Number(expires) })
          }}
        >
          <FormGrid>
            <Field label="Amount" htmlFor="amount">
              <Input id="amount" inputMode="decimal" autoFocus placeholder="0.00" value={amount} onChange={event => setAmount(event.target.value.replace(',', '.'))} />
            </Field>
            <Field label="Currency" htmlFor="currency" hint="Priced in fiat, paid in crypto at the live rate.">
              <SimpleSelect id="currency" value={currency} onChange={setCurrency} options={[...CURRENCIES, ...CRYPTO_CURRENCIES].map(code => ({ value: code, label: code }))} />
            </Field>
          </FormGrid>
          <Field label="Description" htmlFor="description" optional>
            <Textarea id="description" rows={2} value={description} onChange={event => setDescription(event.target.value)} placeholder="Consulting — October" />
          </Field>
          <FormGrid>
            <Field label="Customer email" htmlFor="email" optional hint="Receipts and refunds are sent here.">
              <Input id="email" type="email" value={email} onChange={event => setEmail(event.target.value)} />
            </Field>
            <Field label="Order reference" htmlFor="order" optional>
              <Input id="order" value={orderId} onChange={event => setOrderId(event.target.value)} placeholder="#1042" />
            </Field>
          </FormGrid>
          {email && (
            <label className="flex items-center gap-2 text-body text-ink">
              <Checkbox checked={sendEmail} onCheckedChange={checked => setSendEmail(checked === true)} />
              Email the payment link to {email}
            </label>
          )}
          <Field label="Link expires after" htmlFor="expires">
            <SimpleSelect id="expires" value={expires} onChange={setExpires} options={EXPIRATIONS} />
          </Field>
          <Field label="Accepted crypto">
            <AssetPicker value={assets} onChange={setAssets} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="create-invoice" disabled={!amount || create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}Create request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
