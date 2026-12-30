import type { Metadata } from 'next'
import { db } from '@zpay/db'
import { CheckoutRenderer } from '@/components/checkout/CheckoutRenderer'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const session = await db.checkoutSession.findUnique({ where: { id }, select: { storeId: true } })
  const store = session ? await db.store.findUnique({ where: { id: session.storeId }, select: { name: true, iconUrl: true, logoUrl: true } }) : null
  return { title: store ? `Checkout · ${store.name}` : 'Checkout', icons: store?.iconUrl || store?.logoUrl ? { icon: store.iconUrl || store.logoUrl } : undefined, robots: { index: false, follow: false } }
}

export default async function CheckoutSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <CheckoutRenderer source={{ kind: 'session', id }} />
}
