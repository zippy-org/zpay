'use client'

import { BookOpen, Code2, FileText, Link2, MonitorSmartphone, Repeat } from 'lucide-react'
import Link from 'next/link'
import { SetupGuide } from '@/components/features/home/SetupGuide'
import { PageHeader, Section } from '@/components/shared/page'

const PATHS = [
  { icon: <Link2 />, title: 'Payment links', description: 'No code. Share a link or QR code on social media, email or in store.', href: '/dashboard/payment-links/new', cta: 'Create a link' },
  { icon: <FileText />, title: 'Payment requests', description: 'Send a one-off invoice to a client, paid in the crypto of their choice.', href: '/dashboard/payments', cta: 'Request a payment' },
  { icon: <Repeat />, title: 'Subscriptions', description: 'Recurring billing with prepaid balances, reminders and a customer portal.', href: '/dashboard/subscriptions', cta: 'Set up a plan' },
  { icon: <Code2 />, title: 'Checkout API', description: 'Create checkout sessions from your backend, redirect, receive webhooks.', href: '/dashboard/developers', cta: 'See the quickstart' },
  { icon: <MonitorSmartphone />, title: 'Embedded checkout', description: 'Open the checkout in a modal on your site with one script tag (zpay.js).', href: '/dashboard/developers', cta: 'Copy the snippet' },
  { icon: <BookOpen />, title: 'API reference', description: 'Every endpoint, field and event, with an OpenAPI file for code generators.', href: '/docs', cta: 'Open the docs', external: true },
]

export default function GetStartedPage() {
  return (
    <>
      <PageHeader title="Get started" description="Everything runs in test mode until you add a mainnet wallet: try every flow with simulated payments first." />
      <SetupGuide full />
      <Section title="Choose how to get paid" size="md">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {PATHS.map(path => {
            const content = (
              <>
                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-status-info-bg text-primary [&_svg]:h-4 [&_svg]:w-4">{path.icon}</span>
                <span className="text-body font-semibold text-ink">{path.title}</span>
                <span className="flex-1 text-caption text-secondary-text">{path.description}</span>
                <span className="text-body font-semibold text-primary">{path.cta} →</span>
              </>
            )
            const className = 'flex flex-col gap-2 rounded-lg bg-white p-4 shadow-[0_0_0_1px_var(--border)] transition-shadow hover:shadow-[0_0_0_1px_var(--input),0_2px_8px_rgba(0,0,0,0.05)]'
            return path.external ? (
              <a key={path.title} href={path.href} target="_blank" rel="noopener noreferrer" className={className}>
                {content}
              </a>
            ) : (
              <Link key={path.title} href={path.href} className={className}>
                {content}
              </Link>
            )
          })}
        </div>
      </Section>
    </>
  )
}
