import type { Metadata } from 'next'
import { db } from '@zpay/db'
import { CheckoutRenderer } from '@/components/checkout/CheckoutRenderer'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const invoice = await db.invoice.findUnique({ where: { id }, select: { storeId: true, number: true } })
  const store = invoice ? await db.store.findUnique({ where: { id: invoice.storeId }, select: { name: true, iconUrl: true, logoUrl: true } }) : null
  return { title: store ? `${store.name} · ${invoice!.number}` : 'Payment', icons: store?.iconUrl || store?.logoUrl ? { icon: store.iconUrl || store.logoUrl } : undefined, robots: { index: false, follow: false } }
}

export default async function HostedInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <CheckoutRenderer source={{ kind: 'invoice', id }} />
}
