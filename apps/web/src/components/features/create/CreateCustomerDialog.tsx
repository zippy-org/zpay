'use client'

import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Field, FormGrid } from '@/components/shared/form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'

export const CreateCustomerDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const router = useRouter()
  const utils = api.useUtils()
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const create = api.customers.create.useMutation({
    onSuccess: async customer => {
      await utils.customers.invalidate()
      toast.success('Customer created')
      onOpenChange(false)
      setEmail('')
      setName('')
      setPhone('')
      router.push(`/dashboard/customers/${customer.id}`)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Create a customer</DialogTitle>
        </DialogHeader>
        <form id="create-customer" className="flex flex-col gap-4" onSubmit={event => (event.preventDefault(), create.mutate({ email, name, phone }))}>
          <Field label="Name">
            <Input autoFocus value={name} onChange={event => setName(event.target.value)} />
          </Field>
          <FormGrid>
            <Field label="Email">
              <Input type="email" value={email} onChange={event => setEmail(event.target.value)} />
            </Field>
            <Field label="Phone" optional>
              <Input value={phone} onChange={event => setPhone(event.target.value)} />
            </Field>
          </FormGrid>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="create-customer" disabled={(!email && !name) || create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}Create customer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
