'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { draftToInput, emptyLinkDraft, PaymentLinkBuilder } from '@/components/features/links/PaymentLinkBuilder'
import { PageHeader } from '@/components/shared/page'
import { api } from '@/lib/trpc'

export default function NewPaymentLinkPage() {
  const router = useRouter()
  const [draft, setDraft] = useState(emptyLinkDraft())
  const create = api.checkout.createLink.useMutation({
    onSuccess: async link => {
      await navigator.clipboard.writeText(link.url).catch(() => undefined)
      toast.success('Payment link created', { description: 'URL copied to your clipboard.' })
      router.push(`/dashboard/payment-links/${link.id}`)
    },
  })
  return (
    <>
      <PageHeader breadcrumb={{ label: 'Payment links', href: '/dashboard/payment-links' }} title="New payment link" />
      <PaymentLinkBuilder draft={draft} onChange={setDraft} onSubmit={() => create.mutate(draftToInput(draft))} submitting={create.isPending} submitLabel="Create link" />
    </>
  )
}
