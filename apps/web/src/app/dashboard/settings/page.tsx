'use client'

import { Bell, Building2, CreditCard, History, KeyRound, Palette, ShieldCheck, Users, Wallet } from 'lucide-react'
import Link from 'next/link'
import { useCan } from '@/components/layout/shell/DashboardContext'
import { PageHeader, Section } from '@/components/shared/page'

const Card = ({ href, icon, title, description }: { href: string; icon: React.ReactNode; title: string; description: string }) => (
  <Link href={href} className="group flex gap-3 rounded-lg bg-white p-4 shadow-[0_0_0_1px_var(--border)] transition-shadow hover:shadow-[0_0_0_1px_var(--input),0_2px_8px_rgba(0,0,0,0.05)]">
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-subdued text-secondary-text group-hover:text-primary [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
    <span>
      <span className="block text-body font-semibold text-ink group-hover:text-primary">{title}</span>
      <span className="block text-caption text-secondary-text">{description}</span>
    </span>
  </Link>
)

export default function SettingsPage() {
  const canTeam = useCan('team:write')
  return (
    <>
      <PageHeader title="Settings" />
      <Section title="Personal" size="md">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Card href="/dashboard/settings/profile" icon={<ShieldCheck />} title="Profile & security" description="Name, password, two-step authentication, active sessions." />
        </div>
      </Section>
      <Section title="Business" size="md">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Card href="/dashboard/settings/general" icon={<Building2 />} title="Business details" description="Name, default currency, timezone, statement descriptor." />
          <Card href="/dashboard/settings/payments" icon={<CreditCard />} title="Payment rules" description="Expiration, rate lock, tolerance, overpayments, confirmations, rates." />
          <Card href="/dashboard/branding" icon={<Palette />} title="Checkout design" description="Logo, colors, themes, fields and texts of hosted pages." />
          <Card href="/dashboard/wallets" icon={<Wallet />} title="Wallets" description="Where payments land, accepted coins and tokens." />
          {canTeam && <Card href="/dashboard/settings/team" icon={<Users />} title="Team" description="Invite teammates and manage roles." />}
          <Card href="/dashboard/settings/notifications" icon={<Bell />} title="Notifications" description="Email, Telegram, Discord and Slack alerts." />
          <Card href="/dashboard/developers/api-keys" icon={<KeyRound />} title="API keys" description="Secret, restricted and publishable keys." />
          <Card href="/dashboard/settings/audit" icon={<History />} title="Audit log" description="Who changed what, and when." />
        </div>
      </Section>
    </>
  )
}
