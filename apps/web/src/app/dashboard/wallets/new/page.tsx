'use client'

import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { WalletWizard } from '@/components/features/wallets/WalletWizard'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { PageHeader } from '@/components/shared/page'
import { api } from '@/lib/trpc'

export default function NewWalletPage() {
  const router = useRouter()
  const utils = api.useUtils()
  const { livemode } = useDashboard()
  return (
    <>
      <PageHeader breadcrumb={{ label: 'Wallets', href: '/dashboard/wallets' }} title={livemode ? 'Add a wallet' : 'Add a test wallet'} description="Pick a chain and how payments should reach you. Nothing here can spend your funds." />
      <div className="max-w-[760px]">
        <WalletWizard
          livemode={livemode}
          onCreated={async walletId => {
            await utils.wallets.invalidate()
            toast.success('Wallet connected', { description: 'Its assets are now offered at checkout.' })
            router.push(`/dashboard/wallets/${walletId}`)
          }}
        />
      </div>
    </>
  )
}
