'use client'

import { BookOpen, CircleHelp, FileText, Link2, Menu, Package, Plus, Repeat, Settings, Tag, User } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { useCreate } from '@/components/features/create/CreateProvider'
import { GlobalSearch } from './GlobalSearch'
import { ModeToggle } from './ModeToggle'
import { NotificationsMenu } from './NotificationsMenu'
import { SidebarContent } from './Sidebar'
import { iconButtonClassName } from './styles'

export const Topbar = () => {
  const [mobileOpen, setMobileOpen] = useState(false)
  const create = useCreate()
  return (
    <>
      <div className="sticky top-0 z-30 bg-white">
        <div className="mx-auto flex h-[60px] w-full max-w-[1360px] items-center gap-3 px-4 md:px-8 xl:px-10">
          <button type="button" aria-label="Open navigation" className={cn(iconButtonClassName, 'md:hidden')} onClick={() => setMobileOpen(true)}>
            <Menu className="h-4 w-4" />
          </button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1">
            <ModeToggle />
            <NotificationsMenu />
            <DropdownMenu>
              <DropdownMenuTrigger aria-label="Help" className={iconButtonClassName}>
                <CircleHelp className="h-4 w-4" strokeWidth={1.75} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[240px]">
                <DropdownMenuLabel>Help</DropdownMenuLabel>
                <DropdownMenuItem asChild>
                  <Link href="/dashboard/get-started">
                    <BookOpen className="text-subdued" strokeWidth={1.75} />
                    Setup guide
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href="/docs" target="_blank" rel="noopener noreferrer">
                    <FileText className="text-subdued" strokeWidth={1.75} />
                    API reference
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Link href="/dashboard/settings" aria-label="Settings" className={iconButtonClassName}>
              <Settings className="h-4 w-4" strokeWidth={1.75} />
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger aria-label="Create" className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-white shadow-xs outline-none transition-colors hover:bg-primary-hover focus-visible:shadow-[0_0_0_4px_rgba(0,121,208,0.25)]">
                <Plus className="h-4 w-4" strokeWidth={2.5} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[220px]">
                <DropdownMenuLabel>Create</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => create.open('invoice')}>
                  <FileText className="text-subdued" strokeWidth={1.75} />
                  Payment request
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/dashboard/payment-links/new">
                    <Link2 className="text-subdued" strokeWidth={1.75} />
                    Payment link
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => create.open('product')}>
                  <Package className="text-subdued" strokeWidth={1.75} />
                  Product
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => create.open('customer')}>
                  <User className="text-subdued" strokeWidth={1.75} />
                  Customer
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => create.open('subscription')}>
                  <Repeat className="text-subdued" strokeWidth={1.75} />
                  Subscription
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => create.open('coupon')}>
                  <Tag className="text-subdued" strokeWidth={1.75} />
                  Coupon
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[260px] p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarContent onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  )
}
