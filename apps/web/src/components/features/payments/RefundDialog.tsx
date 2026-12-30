'use client'

import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ChoiceCard, Field, SimpleSelect } from '@/components/shared/form'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/trpc'

const REASONS = [
  { value: 'requested_by_customer', label: 'Requested by customer' },
  { value: 'duplicate', label: 'Duplicate payment' },
  { value: 'overpayment', label: 'Overpayment' },
  { value: 'fraudulent', label: 'Fraudulent' },
  { value: 'other', label: 'Other' },
]

export const RefundDialog = ({ open, onOpenChange, invoiceId, refundable, currency, hasCustomer, defaultAsset }: { open: boolean; onOpenChange: (open: boolean) => void; invoiceId: string; refundable: string; currency: string; hasCustomer: boolean; defaultAsset?: string }) => {
  const utils = api.useUtils()
  const assets = api.wallets.paymentAssets.useQuery(undefined, { enabled: open })
  const [amount, setAmount] = useState(refundable)
  const [method, setMethod] = useState<'claim_link' | 'balance'>('claim_link')
  const [asset, setAsset] = useState(defaultAsset ?? '')
  const [reason, setReason] = useState('requested_by_customer')
  const [note, setNote] = useState('')
  const [notify, setNotify] = useState(true)
  useEffect(() => {
    if (open) {
      setAmount(refundable)
      setAsset(defaultAsset ?? '')
    }
  }, [open, refundable, defaultAsset])
  const create = api.treasury.createRefund.useMutation({
    onSuccess: async refund => {
      await utils.payments.get.invalidate({ id: invoiceId })
      await utils.treasury.refunds.invalidate()
      if (refund.claim_url) {
        await navigator.clipboard.writeText(refund.claim_url).catch(() => undefined)
        toast.success('Refund created', { description: notify ? 'The claim link was emailed and copied to your clipboard.' : 'Claim link copied to your clipboard.' })
      } else toast.success('Credited to the customer balance')
      onOpenChange(false)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Refund payment</DialogTitle>
          <DialogDescription>Crypto refunds need the customer's address: they receive a secure link to choose a crypto and paste their wallet.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label={`Amount (${currency})`} hint={`Up to ${refundable} ${currency} can be refunded.`}>
            <Input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value.replace(',', '.'))} />
          </Field>
          <div className="flex flex-col gap-2">
            <ChoiceCard selected={method === 'claim_link'} onSelect={() => setMethod('claim_link')} title="Send crypto back" description="The customer claims the refund with their address, you approve and send it from your wallet." />
            <ChoiceCard selected={method === 'balance'} onSelect={() => setMethod('balance')} disabled={!hasCustomer} title="Store credit" description={hasCustomer ? 'Credit the customer balance instantly; it pays future invoices and renewals.' : 'Requires a customer on the invoice.'} />
          </div>
          {method === 'claim_link' && (
            <Field label="Suggested crypto" hint="The customer can still pick another accepted crypto.">
              <SimpleSelect value={asset} onChange={setAsset} placeholder="Same as paid" options={(assets.data ?? []).map(entry => ({ value: entry.code, label: `${entry.symbol} · ${entry.chainName}` }))} />
            </Field>
          )}
          <Field label="Reason">
            <SimpleSelect value={reason} onChange={setReason} options={REASONS} />
          </Field>
          <Field label="Note" optional>
            <Textarea rows={2} value={note} onChange={event => setNote(event.target.value)} />
          </Field>
          {method === 'claim_link' && (
            <label className="flex items-center gap-2 text-body text-ink">
              <Checkbox checked={notify} onCheckedChange={checked => setNotify(Boolean(checked))} />
              Email the claim link to the customer
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => create.mutate({ invoiceId, amount, method, asset: asset || undefined, reason, note: note || undefined, notify })} disabled={!amount || create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}Refund {amount} {currency}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
