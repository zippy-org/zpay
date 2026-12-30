import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { readSession } from '@/server/session'

export const dynamic = 'force-dynamic'

export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  if (!(await readSession())) redirect('/login?next=/onboarding')
  return children
}
