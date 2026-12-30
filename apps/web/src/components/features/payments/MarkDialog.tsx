'use client'

import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Field, Segmented } from '@/components/shared/form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/trpc'

export const MarkDialog = ({ open, onOpenChange, invoiceId }: { open: boolean; onOpenChange: (open: boolean) => void; invoiceId: string }) => {
  const utils = api.useUtils()
  const [status, setStatus] = useState<'paid' | 'invalid'>('paid')
  const [reason, setReason] = useState('')
  const mark = api.payments.mark.useMutation({
    onSuccess: async () => {
      await utils.payments.invalidate()
      toast.success(`Marked as ${status}`)
      onOpenChange(false)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Change status manually</DialogTitle>
          <DialogDescription>Use it for payments settled outside ZPay or confirmed by other means. The change is recorded in the audit log and sent as invoice.marked.</DialogDescription>
        </DialogHeader>
        <Segmented value={status} onChange={setStatus} options={[{ value: 'paid', label: 'Mark as paid' }, { value: 'invalid', label: 'Mark as invalid' }]} />
        <Field label="Reason">
          <Textarea rows={3} value={reason} onChange={event => setReason(event.target.value)} placeholder="Paid by bank transfer on Oct 12" />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant={status === 'invalid' ? 'destructive' : 'default'} onClick={() => mark.mutate({ id: invoiceId, status, reason })} disabled={!reason.trim() || mark.isPending}>
            {mark.isPending && <Loader2 className="animate-spin" />}Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
