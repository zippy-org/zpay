'use client'

import { ShieldAlert, ShieldCheck, SquareTerminal } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { api } from '@/lib/trpc'
import { cn } from '@/lib/utils'
import { useDashboard } from './DashboardContext'

/** Fixed bottom bar (Stripe): developer entry, worker health and 2FA state. */
export const DeveloperBar = () => {
  const pathname = usePathname()
  const { me } = useDashboard()
  const health = api.admin.overview.useQuery(undefined, { enabled: Boolean(me?.user?.isServerAdmin), refetchInterval: 60_000, retry: false })
  const active = pathname.startsWith('/dashboard/developers')
  const heartbeat = health.data?.heartbeat?.at ? (Date.now() - new Date(health.data.heartbeat.at).getTime()) / 1000 : null
  return (
    <div className="flex h-10 shrink-0 items-center justify-between border-t border-border bg-white px-3">
      <Link href="/dashboard/developers" className={cn('flex h-[30px] items-center gap-2.5 rounded-md px-2 text-body transition-colors', active ? 'font-semibold text-primary' : 'text-ink hover:bg-surface-hover')}>
        <SquareTerminal className={cn('h-4 w-4', active ? 'text-primary' : 'text-secondary-text')} strokeWidth={1.75} />
        Developers
      </Link>
      <div className="flex items-center gap-1">
        {me?.user?.isServerAdmin && (
          <Link href="/dashboard/admin" className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-caption font-medium text-subdued hover:bg-surface-hover hover:text-ink sm:flex">
            <span className={cn('h-2 w-2 rounded-full', heartbeat === null ? 'bg-[#a3acba]' : heartbeat < 120 ? 'bg-status-success-fg' : 'bg-destructive')} />
            {heartbeat === null ? 'Worker: unknown' : heartbeat < 120 ? 'Worker online' : 'Worker offline'}
          </Link>
        )}
        <Link href="/dashboard/settings/profile" className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-caption font-medium text-subdued hover:bg-surface-hover hover:text-ink sm:flex">
          {me?.user?.totpEnabled ? <ShieldCheck className="h-3.5 w-3.5 text-status-success-fg" strokeWidth={2} /> : <ShieldAlert className="h-3.5 w-3.5 text-status-warning-fg" strokeWidth={2} />}
          {me?.user?.totpEnabled ? 'Two-step authentication on' : 'Two-step authentication off'}
        </Link>
      </div>
    </div>
  )
}
