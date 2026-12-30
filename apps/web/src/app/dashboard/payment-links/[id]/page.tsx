'use client'

import QRCode from 'qrcode'
import { Copy, Download, ExternalLink, Pencil } from 'lucide-react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { draftToInput, PaymentLinkBuilder, type LinkDraft } from '@/components/features/links/PaymentLinkBuilder'
import { CopyableId, DetailLayout, EmptyState, formatDateTime, formatPercent, Money, PageHeader, Property, PropertyList, Section, StatusBadge } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { priceLabel } from '@/lib/pricing'
import { api } from '@/lib/trpc'

export default function PaymentLinkPage() {
  const { id } = useParams<{ id: string }>()
  const utils = api.useUtils()
  const link = api.checkout.link.useQuery({ id })
  const sessions = api.checkout.sessions.useQuery({ paymentLinkId: id })
  const prices = api.catalog.prices.useQuery()
  const [qr, setQr] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<LinkDraft | null>(null)
  const update = api.checkout.updateLink.useMutation({ onSuccess: () => (utils.checkout.invalidate(), toast.success('Payment link updated'), setEditing(false)) })
  useEffect(() => {
    if (link.data) void QRCode.toDataURL(link.data.url, { margin: 1, width: 480, errorCorrectionLevel: 'M' }).then(setQr)
  }, [link.data])
  if (link.isLoading) return <Skeleton className="h-60 w-full" />
  if (!link.data) return <EmptyState title="Payment link not found" />
  const data = link.data
  const all = sessions.data?.data ?? []
  const completed = all.filter(session => session.status === 'complete').length
  const items = (data.line_items as Array<{ price: string; quantity?: number }>).map(item => ({ ...item, price: prices.data?.find(price => price.id === item.price) }))
  const productNames = items.map(item => item.price?.product_name).filter(Boolean).join(', ')
  const startEdit = () => {
    const collect = data.collect as LinkDraft['collect']
    const after = data.after_completion as { type: 'hosted' | 'redirect'; url?: string; message?: string }
    setDraft({
      name: data.name ?? '',
      lineItems: (data.line_items as Array<{ price: string; quantity?: number; adjustableQuantity?: { enabled: boolean } }>).map(item => ({ price: item.price, quantity: item.quantity ?? 1, adjustable: Boolean(item.adjustableQuantity?.enabled) })),
      allowPromotionCodes: data.allow_promotion_codes,
      collect: { name: Boolean(collect.name), phone: Boolean(collect.phone), address: collect.address ?? 'none', terms: Boolean(collect.terms) },
      afterType: after.type,
      afterUrl: after.url ?? '',
      afterMessage: after.message ?? '',
      allowedAssets: data.allowed_assets,
      themeId: data.theme,
      maxRedemptions: data.max_redemptions ? String(data.max_redemptions) : '',
    })
    setEditing(true)
  }
  if (editing && draft) {
    return (
      <>
        <PageHeader breadcrumb={{ label: 'Payment links', href: '/dashboard/payment-links' }} title="Edit payment link" actions={<Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button>} />
        <PaymentLinkBuilder draft={draft} onChange={setDraft} onSubmit={() => update.mutate({ id, ...draftToInput(draft) })} submitting={update.isPending} submitLabel="Save changes" />
      </>
    )
  }
  return (
    <>
      <PageHeader
        breadcrumb={{ label: 'Payment links', href: '/dashboard/payment-links' }}
        title={data.name || productNames || 'Payment link'}
        titleAdornment={data.active ? <Badge variant="success">Active</Badge> : <Badge variant="neutral">Inactive</Badge>}
        actions={
          <>
            <label className="mr-2 flex items-center gap-2 text-body text-ink">
              <Switch checked={data.active} onCheckedChange={active => update.mutate({ id, active })} /> Accepting payments
            </label>
            <Button variant="outline" onClick={startEdit}>
              <Pencil /> Edit
            </Button>
            <Button asChild>
              <a href={data.url} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Open
              </a>
            </Button>
          </>
        }
      />
      <DetailLayout
        aside={
          <PropertyList>
            <Property label="Link ID">
              <CopyableId value={data.id} />
            </Property>
            <Property label="Created">{formatDateTime(new Date(data.created! * 1000))}</Property>
            <Property label="Promotion codes">{data.allow_promotion_codes ? 'Allowed' : 'Not allowed'}</Property>
            <Property label="Limit">{data.max_redemptions ? `${data.max_redemptions} payments` : 'Unlimited'}</Property>
          </PropertyList>
        }
      >
        <Section title="Share" size="md">
          <div className="flex flex-col gap-5 rounded-lg bg-surface-subdued p-5 sm:flex-row sm:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img src={qr} alt="QR code" className="h-36 w-36 rounded-md bg-white p-2" />}
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="flex items-center gap-2 rounded-md bg-white px-3 py-2 shadow-[0_0_0_1px_var(--border)]">
                <span className="min-w-0 flex-1 truncate font-ui-mono text-body text-ink">{data.url}</span>
                <Button variant="ghost" size="icon-sm" aria-label="Copy link" onClick={async () => (await navigator.clipboard.writeText(data.url), toast.success('Link copied'))}>
                  <Copy />
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" asChild>
                  <a href={qr} download={`zpay-link-${data.slug}.png`}>
                    <Download /> Download QR code
                  </a>
                </Button>
                <Button variant="outline" onClick={async () => (await navigator.clipboard.writeText(`<a href="${data.url}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#8544FA;color:#fff;font-weight:600;text-decoration:none">Pay with crypto</a>`), toast.success('Button HTML copied'))}>
                  <Copy /> Copy button HTML
                </Button>
              </div>
            </div>
          </div>
        </Section>
        <Section title="Products" size="md">
          <div className="flex flex-col divide-y divide-border rounded-lg bg-white shadow-[0_0_0_1px_var(--border)]">
            {items.map((item, index) => (
              <Link key={index} href={item.price ? `/dashboard/products/${item.price.product}` : '#'} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-hover">
                <span className="min-w-0">
                  <span className="block truncate text-body font-semibold text-ink">{item.price?.product_name ?? 'Archived price'}</span>
                  {item.price && <span className="block text-caption text-subdued">{priceLabel(item.price)}</span>}
                </span>
                <span className="text-body tabular-nums text-copy">× {item.quantity ?? 1}</span>
              </Link>
            ))}
          </div>
        </Section>
        <Section title="Performance" size="md">
          <div className="grid grid-cols-3 gap-2">
            {[
              ['Checkouts opened', all.length],
              ['Payments', data.times_redeemed],
              ['Conversion', formatPercent(all.length ? (completed / all.length) * 100 : 0)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-white p-4 shadow-[0_0_0_1px_var(--border)]">
                <div className="text-caption text-subdued">{label}</div>
                <div className="text-heading font-bold tabular-nums text-ink">{value}</div>
              </div>
            ))}
          </div>
        </Section>
        <Section title="Recent checkouts" size="md">
          {all.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead className="text-right">Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {all.map(session => (
                  <TableRow key={session.id}>
                    <TableCell>
                      <Money amount={session.amount_total} currency={session.currency} />
                    </TableCell>
                    <TableCell>
                      <StatusBadge kind="session" status={session.status} />
                    </TableCell>
                    <TableCell className="text-copy">{session.customer_email ?? '—'}</TableCell>
                    <TableCell className="text-right text-secondary-text">{formatDateTime(new Date(session.created! * 1000))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-body text-subdued">Nobody opened this link yet.</div>
          )}
        </Section>
      </DetailLayout>
    </>
  )
}
