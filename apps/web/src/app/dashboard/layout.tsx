import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { listStoresForUser } from '@zpay/core'
import { AppShell } from '@/components/layout/shell/AppShell'
import { readSession } from '@/server/session'

export const dynamic = 'force-dynamic'

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await readSession()
  if (!session) redirect('/login')
  if (!(await listStoresForUser(session.user.id)).length) redirect('/onboarding')
  return <AppShell>{children}</AppShell>
}
