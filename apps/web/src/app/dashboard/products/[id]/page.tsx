'use client'

import { Archive, ArchiveRestore, Link2, Loader2, MoreHorizontal, Plus } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { emptyPrice, PriceFields, priceDraftToInput } from '@/components/features/create/PriceFields'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { ImageUpload } from '@/components/shared/ImageUpload'
import { Field } from '@/components/shared/form'
import { CopyableId, DetailLayout, EmptyState, formatDateTime, PageHeader, Property, PropertyList, Section } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/trpc'
import { priceLabel } from '@/lib/pricing'

export default function ProductPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const utils = api.useUtils()
  const { store } = useDashboard()
  const product = api.catalog.product.useQuery({ id })
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [image, setImage] = useState('')
  const [priceOpen, setPriceOpen] = useState(false)
  const [price, setPrice] = useState(emptyPrice())
  useEffect(() => {
    if (product.data) {
      setName(product.data.name)
      setDescription(product.data.description ?? '')
      setImage(product.data.images[0] ?? '')
    }
  }, [product.data])
  const invalidate = () => utils.catalog.invalidate()
  const update = api.catalog.updateProduct.useMutation({ onSuccess: () => (invalidate(), toast.success('Product saved')) })
  const createPrice = api.catalog.createPrice.useMutation({ onSuccess: () => (invalidate(), toast.success('Price added'), setPriceOpen(false)) })
  const updatePrice = api.catalog.updatePrice.useMutation({ onSuccess: () => invalidate() })
  const createLink = api.checkout.createLink.useMutation({ onSuccess: link => (toast.success('Payment link created'), router.push(`/dashboard/payment-links/${link.id}`)) })
  if (product.isLoading) return <Skeleton className="h-60 w-full" />
  if (!product.data) return <EmptyState title="Product not found" />
  const data = product.data
  const dirty = name !== data.name || description !== (data.description ?? '') || image !== (data.images[0] ?? '')
  return (
    <>
      <PageHeader
        breadcrumb={{ label: 'Product catalog', href: '/dashboard/products' }}
        title={data.name}
        titleAdornment={data.active ? null : <Badge variant="neutral">Archived</Badge>}
        actions={
          <>
            <Button variant="outline" onClick={() => update.mutate({ id, active: !data.active })}>
              {data.active ? <Archive /> : <ArchiveRestore />} {data.active ? 'Archive' : 'Restore'}
            </Button>
            <Button onClick={() => update.mutate({ id, name, description, images: image ? [image] : [] })} disabled={!dirty || update.isPending}>
              {update.isPending && <Loader2 className="animate-spin" />}Save
            </Button>
          </>
        }
      />
      <DetailLayout
        aside={
          <PropertyList>
            <Property label="Product ID">
              <CopyableId value={data.id} />
            </Property>
            <Property label="Created">{formatDateTime(new Date(data.created! * 1000))}</Property>
            <Property label="Updated">{formatDateTime(new Date(data.updated! * 1000))}</Property>
          </PropertyList>
        }
      >
        <Section title="Details" size="md">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_140px]">
            <div className="flex flex-col gap-4">
              <Field label="Name">
                <Input value={name} onChange={event => setName(event.target.value)} />
              </Field>
              <Field label="Description" optional>
                <Textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} />
              </Field>
            </div>
            <Field label="Image">
              <ImageUpload value={image} onChange={setImage} square />
            </Field>
          </div>
        </Section>
        <Section title="Pricing" size="md" actions={<Button variant="outline" size="sm" onClick={() => (setPrice(emptyPrice(store?.defaultCurrency ?? 'USD')), setPriceOpen(true))}><Plus /> Add price</Button>}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Price</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>ID</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data.prices ?? []).map(entry => (
                <TableRow key={entry.id}>
                  <TableCell className="font-semibold">
                    {priceLabel(entry)}
                    {!entry.active && <Badge variant="neutral" className="ml-2">Archived</Badge>}
                    {entry.recurring?.trial_period_days ? <span className="ml-2 text-caption font-normal text-subdued">{entry.recurring.trial_period_days}-day trial</span> : null}
                  </TableCell>
                  <TableCell className="text-copy">{entry.type === 'recurring' ? 'Recurring' : entry.custom_unit_amount ? 'Pay what you want' : 'One-off'}</TableCell>
                  <TableCell>
                    <CopyableId value={entry.id} />
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label="Price actions">
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem disabled={!entry.active || createLink.isPending} onSelect={() => createLink.mutate({ name: data.name, lineItems: [{ price: entry.id, quantity: 1 }] })}>
                          <Link2 className="text-subdued" /> Create payment link
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => updatePrice.mutate({ id: entry.id, active: !entry.active })}>
                          <Archive className="text-subdued" /> {entry.active ? 'Archive price' : 'Restore price'}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-2 text-caption text-subdued">
            Prices are immutable once created, like on Stripe: archive a price and add a new one to change an amount. Use price IDs with the <Link href="/docs" className="text-primary">Checkout API</Link>.
          </p>
        </Section>
      </DetailLayout>
      <Dialog open={priceOpen} onOpenChange={setPriceOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Add a price</DialogTitle>
          </DialogHeader>
          <PriceFields value={price} onChange={setPrice} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPriceOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => createPrice.mutate({ productId: id, ...priceDraftToInput(price) })} disabled={(!price.customAmount && !price.amount) || createPrice.isPending}>
              Add price
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
