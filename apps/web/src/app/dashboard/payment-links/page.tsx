'use client'

import { Copy, ExternalLink, Link2, Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { EmptyState, formatDate, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/trpc'

export default function PaymentLinksPage() {
  const router = useRouter()
  const utils = api.useUtils()
  const links = api.checkout.links.useQuery()
  const prices = api.catalog.prices.useQuery()
  const update = api.checkout.updateLink.useMutation({ onSuccess: () => utils.checkout.links.invalidate() })
  const describe = (lineItems: unknown) =>
    (lineItems as Array<{ price: string }>)
      .map(item => prices.data?.find(price => price.id === item.price)?.product_name)
      .filter(Boolean)
      .join(', ')
  return (
    <>
      <PageHeader title="Payment links" description="Shareable pages to sell products or subscriptions without writing code." actions={<Button asChild><Link href="/dashboard/payment-links/new"><Plus /> New link</Link></Button>} />
      {links.isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : !links.data?.data.length ? (
        <EmptyState icon={<Link2 />} title="No payment links yet" description="Create a link, share it on social media, by email or as a QR code." action={<Button asChild><Link href="/dashboard/payment-links/new"><Plus /> Create a payment link</Link></Button>} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Link</TableHead>
              <TableHead>URL</TableHead>
              <TableHead className="text-right">Payments</TableHead>
              <TableHead>Active</TableHead>
              <TableHead className="text-right">Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {links.data.data.map(link => (
              <TableRow key={link.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/payment-links/${link.id}`)}>
                <TableCell>
                  <span className="block font-semibold text-ink">{link.name || describe(link.line_items) || link.id}</span>
                  {link.name && <span className="block truncate text-caption text-subdued">{describe(link.line_items)}</span>}
                </TableCell>
                <TableCell onClick={event => event.stopPropagation()}>
                  <span className="flex items-center gap-1">
                    <span className="max-w-[240px] truncate font-ui-mono text-caption text-copy">{link.url.replace(/^https?:\/\//, '')}</span>
                    <button type="button" aria-label="Copy URL" className="rounded p-1 text-subdued hover:bg-surface-hover hover:text-ink" onClick={async () => (await navigator.clipboard.writeText(link.url), toast.success('Link copied'))}>
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <a href={link.url} target="_blank" rel="noopener noreferrer" aria-label="Open link" className="rounded p-1 text-subdued hover:bg-surface-hover hover:text-ink">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {link.times_redeemed}
                  {link.max_redemptions ? <span className="text-subdued"> / {link.max_redemptions}</span> : null}
                </TableCell>
                <TableCell onClick={event => event.stopPropagation()}>
                  <Switch checked={link.active} onCheckedChange={active => update.mutate({ id: link.id, active })} />
                </TableCell>
                <TableCell className="text-right text-secondary-text">{formatDate(new Date(link.created! * 1000))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
