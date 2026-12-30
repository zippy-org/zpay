'use client'

import type { ReactNode } from 'react'
import { CreateProvider } from '@/components/features/create/CreateProvider'
import { ConfirmProvider } from '@/components/shared/ConfirmProvider'
import { DashboardProvider } from './DashboardContext'
import { DeveloperBar } from './DeveloperBar'
import { TestModeBanner } from './ModeToggle'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'

/** Stripe Dashboard chrome: 240px sidebar, sticky search bar, content column, developer bar. */
export const AppShell = ({ children }: { children: ReactNode }) => (
  <DashboardProvider>
    <ConfirmProvider>
      <CreateProvider>
        <div className="zp-app flex h-screen w-screen flex-col overflow-hidden bg-white">
          <TestModeBanner />
          <div className="flex min-h-0 flex-1">
            <Sidebar />
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
                <Topbar />
                <main className="mx-auto w-full max-w-[1360px] px-4 pb-16 pt-4 md:px-8 xl:px-10">{children}</main>
              </div>
            </div>
          </div>
          <DeveloperBar />
        </div>
      </CreateProvider>
    </ConfirmProvider>
  </DashboardProvider>
)
