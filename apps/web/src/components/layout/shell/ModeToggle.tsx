'use client'

import { useRouter } from 'next/navigation'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/trpc'
import { useDashboard } from './DashboardContext'

/** Stripe's "Test mode" switch: test data, testnets and the payment simulator. */
export const ModeToggle = () => {
  const router = useRouter()
  const utils = api.useUtils()
  const { livemode } = useDashboard()
  const setMode = api.stores.setMode.useMutation({
    onSuccess: async () => {
      await utils.invalidate()
      router.refresh()
    },
  })
  return (
    <label className="mr-1 hidden cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-caption font-semibold text-secondary-text hover:bg-surface-hover sm:inline-flex">
      <span className={livemode ? '' : 'text-[#c84801]'}>Test mode</span>
      <Switch checked={!livemode} disabled={setMode.isPending} onCheckedChange={checked => setMode.mutate({ livemode: !checked })} className="data-[state=checked]:bg-[#f5a623]" />
    </label>
  )
}

export const TestModeBanner = () => {
  const { livemode, store } = useDashboard()
  if (!store || livemode) return null
  return (
    <div className="relative z-40 flex h-7 shrink-0 items-center justify-center border-b border-[#f5a623] bg-[#fff8e5] px-4 text-caption font-medium text-[#8a4b00]">
      <span className="rounded-b-md bg-[#f5a623] px-2 py-0.5 text-2xs font-bold uppercase tracking-wide text-white">Test mode</span>
      <span className="ml-3 hidden truncate sm:inline">You're using test data: payments run on testnets and can be simulated. Switch off test mode to accept real crypto.</span>
    </div>
  )
}
