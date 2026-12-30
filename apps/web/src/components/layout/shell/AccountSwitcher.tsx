'use client'

import { Check, ChevronDown, LogOut, Plus, Settings, ShieldCheck, UserRound } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { BrandMark } from '@/components/layout/BrandMark'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { api } from '@/lib/trpc'
import { cn } from '@/lib/utils'
import { useDashboard } from './DashboardContext'
import { SignOutDialog } from './SignOutDialog'

const StoreTile = ({ name, logoUrl, color, size = 22 }: { name: string; logoUrl?: string; color?: string; size?: number }) =>
  logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoUrl} alt="" className="shrink-0 rounded-md object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-md text-[11px] font-bold uppercase text-white" style={{ width: size, height: size, background: color ?? '#8544FA' }}>
      {name.slice(0, 1)}
    </span>
  )

/** Store switcher + account menu (Stripe's account dropdown). */
export const AccountSwitcher = () => {
  const router = useRouter()
  const utils = api.useUtils()
  const { me, store } = useDashboard()
  const [signOutOpen, setSignOutOpen] = useState(false)
  const switchStore = api.stores.switch.useMutation({
    onSuccess: async () => {
      await utils.invalidate()
      router.push('/dashboard')
      router.refresh()
    },
  })
  const user = me?.user
  const stores = me?.stores ?? []
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="group flex h-9 w-full items-center gap-2 rounded-md px-2 text-left outline-none transition-colors hover:bg-surface-hover focus-visible:shadow-[0_0_0_4px_rgba(0,121,208,0.25)] data-[state=open]:bg-surface-hover">
          {store ? <StoreTile name={store.name} logoUrl={store.iconUrl || store.logoUrl} color={store.brandColor} /> : <BrandMark size={22} />}
          <span className="min-w-0 flex-1 truncate text-body font-semibold text-ink">{store?.name ?? 'ZPay'}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-subdued transition-transform group-data-[state=open]:rotate-180" strokeWidth={2} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[280px]">
          <div className="flex flex-col items-center gap-1 px-3 pb-3 pt-4 text-center">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-status-neutral-bg text-caption font-bold uppercase text-secondary-text">{(user?.name || user?.email || '?').slice(0, 2)}</span>
            <span className="max-w-full truncate text-body font-semibold text-ink">{user?.name || 'Account'}</span>
            <span className="max-w-full truncate text-caption text-subdued">{user?.email}</span>
            {user?.isServerAdmin && <span className="mt-1 rounded border border-status-info-border bg-status-info-bg px-1.5 text-2xs font-semibold text-status-info-fg">Server administrator</span>}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Stores</DropdownMenuLabel>
          {stores.map(entry => (
            <DropdownMenuItem key={entry.id} onSelect={() => entry.id !== store?.id && switchStore.mutate({ storeId: entry.id })}>
              <StoreTile name={entry.name} logoUrl={entry.logoUrl} color={entry.brandColor} size={18} />
              <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              <span className="text-2xs text-subdued">{entry.role}</span>
              {entry.id === store?.id && <Check className={cn('h-3.5 w-3.5 text-primary')} />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => router.push('/onboarding?new=1')}>
            <Plus className="h-4 w-4 text-subdued" strokeWidth={1.75} />
            New store
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => router.push('/dashboard/settings/profile')}>
            <UserRound className="h-4 w-4 text-subdued" strokeWidth={1.75} />
            Profile & security
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => router.push('/dashboard/settings')}>
            <Settings className="h-4 w-4 text-subdued" strokeWidth={1.75} />
            Store settings
          </DropdownMenuItem>
          {user?.isServerAdmin && (
            <DropdownMenuItem onSelect={() => router.push('/dashboard/admin')}>
              <ShieldCheck className="h-4 w-4 text-subdued" strokeWidth={1.75} />
              Server admin
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setSignOutOpen(true)}>
            <LogOut className="h-4 w-4 text-subdued" strokeWidth={1.75} />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SignOutDialog open={signOutOpen} onOpenChange={setSignOutOpen} />
    </>
  )
}
