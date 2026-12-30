'use client'

import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { ImageUpload } from '@/components/shared/ImageUpload'
import { Field } from '@/components/shared/form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/trpc'
import { emptyPrice, PriceFields, priceDraftToInput } from './PriceFields'

export const CreateProductDialog = ({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated?: (product: { id: string; prices?: Array<{ id: string }> }) => void }) => {
  const router = useRouter()
  const utils = api.useUtils()
  const { store } = useDashboard()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [image, setImage] = useState('')
  const [price, setPrice] = useState(emptyPrice())
  useEffect(() => {
    if (open) setPrice(emptyPrice(store?.defaultCurrency ?? 'USD'))
  }, [open, store?.defaultCurrency])
  const create = api.catalog.createProduct.useMutation({
    onSuccess: async product => {
      await utils.catalog.invalidate()
      toast.success('Product created')
      onOpenChange(false)
      setName('')
      setDescription('')
      setImage('')
      if (onCreated) onCreated(product)
      else router.push(`/dashboard/products/${product.id}`)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Add a product</DialogTitle>
          <DialogDescription>Products and prices power payment links, checkout sessions and subscriptions.</DialogDescription>
        </DialogHeader>
        <form
          id="create-product"
          className="flex flex-col gap-4"
          onSubmit={event => {
            event.preventDefault()
            create.mutate({ name, description: description || undefined, images: image ? [image] : [], price: priceDraftToInput(price) })
          }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_120px]">
            <div className="flex flex-col gap-4">
              <Field label="Name">
                <Input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="Premium plan" />
              </Field>
              <Field label="Description" optional>
                <Textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} />
              </Field>
            </div>
            <Field label="Image" optional>
              <ImageUpload value={image} onChange={setImage} square />
            </Field>
          </div>
          <div className="border-t border-border pt-4">
            <div className="mb-3 text-body font-semibold text-ink">Price</div>
            <PriceFields value={price} onChange={setPrice} />
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="create-product" disabled={!name || (!price.customAmount && !price.amount) || create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}Add product
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
