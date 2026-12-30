'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { AccountSwitcher } from './AccountSwitcher'
import { useDashboard } from './DashboardContext'
import { ADMIN_NAVIGATION, isNavigationActive, PRIMARY_NAVIGATION, PRODUCT_NAVIGATION, SETUP_NAVIGATION, type NavigationEntry } from './navigation'

const SidebarLink = ({ entry, active, onNavigate }: { entry: NavigationEntry; active: boolean; onNavigate?: () => void }) => {
  const Icon = entry.icon
  return (
    <Link
      href={entry.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn('group flex h-[30px] items-center gap-2.5 rounded-md px-2 text-body transition-colors', active ? 'font-semibold text-primary' : 'text-ink hover:bg-surface-hover')}
    >
      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-primary' : 'text-secondary-text')} strokeWidth={1.75} />
      <span className="truncate">{entry.label}</span>
      {entry.badge && <span className="ml-auto rounded bg-status-info-bg px-1 text-2xs font-semibold text-status-info-fg">{entry.badge}</span>}
    </Link>
  )
}

const SidebarSection = ({ title, children }: { title?: string; children: React.ReactNode }) => (
  <div className="flex flex-col">
    {title && <div className="mb-1 px-2 text-caption font-medium text-subdued">{title}</div>}
    <div className="flex flex-col gap-px">{children}</div>
  </div>
)

export const SidebarContent = ({ onNavigate }: { onNavigate?: () => void }) => {
  const pathname = usePathname()
  const { me } = useDashboard()
  const render = (entries: NavigationEntry[]) => entries.map(entry => <SidebarLink key={entry.href} entry={entry} active={isNavigationActive(pathname, entry)} onNavigate={onNavigate} />)
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[60px] shrink-0 items-center px-3">
        <AccountSwitcher />
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 pb-6 pt-3">
        <SidebarSection>{render(PRIMARY_NAVIGATION)}</SidebarSection>
        <SidebarSection title="Products">{render(PRODUCT_NAVIGATION)}</SidebarSection>
        <SidebarSection title="Setup">{render(SETUP_NAVIGATION)}</SidebarSection>
        {me?.user?.isServerAdmin && <SidebarSection title="Administration">{render(ADMIN_NAVIGATION)}</SidebarSection>}
      </nav>
    </div>
  )
}

export const Sidebar = () => (
  <aside className="hidden w-[240px] shrink-0 border-r border-border bg-white md:block">
    <SidebarContent />
  </aside>
)
