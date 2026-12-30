'use client'

import { Bell, CheckCheck } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { formatRelative } from '@/components/shared/page'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { api } from '@/lib/trpc'
import { cn } from '@/lib/utils'
import { iconButtonClassName } from './styles'

/** Notification center (payments received, partial payments, refunds to send…). */
export const NotificationsMenu = () => {
  const router = useRouter()
  const utils = api.useUtils()
  const inbox = api.notifications.inbox.useQuery(undefined, { refetchInterval: 30_000 })
  const markRead = api.notifications.markRead.useMutation({ onSuccess: () => utils.notifications.inbox.invalidate() })
  const markAll = api.notifications.markAllRead.useMutation({ onSuccess: () => utils.notifications.inbox.invalidate() })
  const unread = inbox.data?.unread ?? 0
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Notifications" className={cn(iconButtonClassName, 'relative')}>
        <Bell className="h-4 w-4" strokeWidth={1.75} />
        {unread > 0 && <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-destructive px-[3px] text-[9px] font-bold leading-none text-white">{unread > 9 ? '9+' : unread}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[360px] p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
          <span className="text-body font-semibold text-ink">Notifications</span>
          {unread > 0 && (
            <button type="button" className="inline-flex items-center gap-1 text-caption font-semibold text-primary hover:text-primary-hover" onClick={() => markAll.mutate()}>
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          )}
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {!inbox.data?.items.length ? (
            <div className="px-4 py-10 text-center text-body text-subdued">You're all caught up.</div>
          ) : (
            inbox.data.items.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (!item.readAt) markRead.mutate({ id: item.id })
                  if (item.link) router.push(item.link)
                }}
                className="flex w-full gap-2.5 border-b border-border px-3 py-2.5 text-left last:border-0 hover:bg-surface-hover"
              >
                <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', item.readAt ? 'bg-transparent' : 'bg-primary')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold text-ink">{item.title}</span>
                  {item.body && <span className="line-clamp-2 block text-caption text-copy">{item.body}</span>}
                  <span className="mt-0.5 block text-2xs text-subdued">{formatRelative(item.createdAt)}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
