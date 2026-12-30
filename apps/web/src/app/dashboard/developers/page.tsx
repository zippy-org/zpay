'use client'

import { AlertTriangle, ArrowRight, KeyRound, Radio, Webhook } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { CodeBlock } from '@/components/shared/CodeBlock'
import { formatRelative, Section, StatusBadge } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { eventLabel } from '@/lib/events'
import { api } from '@/lib/trpc'

const Stat = ({ icon, label, value, href, tone }: { icon: React.ReactNode; label: string; value: React.ReactNode; href: string; tone?: 'warning' }) => (
  <Link href={href} className="group flex items-center gap-3 rounded-lg bg-white p-4 shadow-[0_0_0_1px_var(--border)] transition-shadow hover:shadow-[0_0_0_1px_var(--input),0_2px_6px_rgba(0,0,0,0.05)]">
    <span className={tone === 'warning' ? 'flex h-9 w-9 items-center justify-center rounded-md bg-status-warning-bg text-status-warning-fg' : 'flex h-9 w-9 items-center justify-center rounded-md bg-status-info-bg text-primary'}>{icon}</span>
    <span className="min-w-0 flex-1">
      <span className="block text-caption text-subdued">{label}</span>
      <span className="block text-body-lg font-semibold text-ink">{value}</span>
    </span>
    <ArrowRight className="h-4 w-4 text-disabled transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
  </Link>
)

export default function DevelopersOverviewPage() {
  const { livemode } = useDashboard()
  const keys = api.developers.apiKeys.useQuery()
  const webhooks = api.developers.webhooks.useQuery()
  const events = api.developers.events.useQuery()
  const errors = api.developers.logs.useQuery({ status: 'error' })
  const [origin, setOrigin] = useState('https://pay.example.com')
  useEffect(() => setOrigin(window.location.origin), [])
  const activeKeys = (keys.data ?? []).filter(key => !key.revoked)
  const publishable = activeKeys.find(key => key.type === 'publishable')
  const failing = (webhooks.data ?? []).filter(endpoint => endpoint.failing_since || endpoint.status === 'disabled')
  const prefix = livemode ? 'sk_live' : 'sk_test'

  const curl = `curl ${origin}/api/v1/checkout/sessions \\
  -u ${prefix}_…: \\
  -H "Idempotency-Key: order_1234" \\
  -d "line_items[0][price_data][currency]=usd" \\
  -d "line_items[0][price_data][unit_amount]=49.00" \\
  -d "line_items[0][price_data][product_data][name]=Pro plan" \\
  -d "line_items[0][quantity]=1" \\
  -d "success_url=https://example.com/thanks"`
  const node = `const res = await fetch('${origin}/api/v1/checkout/sessions', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.ZPAY_SECRET_KEY}\`,
    'Content-Type': 'application/json',
    'Idempotency-Key': 'order_1234',
  },
  body: JSON.stringify({
    line_items: [{ price_data: { currency: 'usd', unit_amount: '49.00', product_data: { name: 'Pro plan' } }, quantity: 1 }],
    success_url: 'https://example.com/thanks',
  }),
})
const session = await res.json()
// redirect the customer to session.url`
  const verify = `import crypto from 'node:crypto'

// ZPay-Signature: t=1700000000,v1=<hex>[,v1=<hex> while a rotated secret is in its grace period]
export const verifyZPay = (rawBody, header, secret, toleranceSec = 300) => {
  const parts = header.split(',').map(part => part.split('='))
  const t = parts.find(([key]) => key === 't')?.[1]
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(\`\${t}.\${rawBody}\`).digest('hex'))
  return parts.some(([key, value]) => key === 'v1' && value.length === expected.length && crypto.timingSafeEqual(Buffer.from(value), expected))
}`
  const embed = `<script src="${origin}/zpay.js" defer></script>
<button data-zpay-link="${origin}/l/your_link">Pay with crypto</button>

<script>
  // or open any checkout / invoice URL in a modal
  ZPay.open('${origin}/c/cs_…', { onSuccess: () => location.assign('/thanks') })
</script>`

  return (
    <div className="flex flex-col">
      <div className="mb-8 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat icon={<KeyRound className="h-4 w-4" />} label="Active API keys" value={activeKeys.length} href="/dashboard/developers/api-keys" />
        <Stat icon={<Webhook className="h-4 w-4" />} label="Webhook endpoints" value={failing.length ? `${webhooks.data?.length ?? 0} · ${failing.length} failing` : (webhooks.data?.length ?? 0)} href="/dashboard/developers/webhooks" tone={failing.length ? 'warning' : undefined} />
        <Stat icon={<AlertTriangle className="h-4 w-4" />} label="API errors (recent)" value={errors.data?.length ?? 0} href="/dashboard/developers/logs" tone={errors.data?.length ? 'warning' : undefined} />
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col">
          <Section title="Create a checkout session" size="md" description="Server-side, with your secret key. Amounts are decimal strings in the fiat currency; the customer picks the crypto.">
            <CodeBlock tabs={[{ label: 'cURL', code: curl }, { label: 'Node.js', code: node }]} />
          </Section>
          <Section title="Verify webhook signatures" size="md" description="Same scheme as Stripe: reject events older than 5 minutes and compare in constant time.">
            <CodeBlock tabs={[{ label: 'Node.js', code: verify }]} />
          </Section>
          <Section title="Embed on any website" size="md" description={publishable ? `Your publishable key ${publishable.prefix}… can create checkouts from existing prices in the browser.` : 'No backend? Use a payment link with the zpay.js button.'}>
            <CodeBlock tabs={[{ label: 'HTML', code: embed }]} />
          </Section>
        </div>
        <Section title="Recent events" size="md" actions={<Link href="/dashboard/developers/events" className="text-body font-semibold text-primary">View all</Link>}>
          <div className="flex flex-col divide-y divide-border rounded-lg bg-white shadow-[0_0_0_1px_var(--border)]">
            {(events.data?.data ?? []).slice(0, 8).map(event => (
              <Link key={event.id} href={`/dashboard/developers/events?id=${event.id}`} className="flex items-center gap-2 px-3 py-2.5 hover:bg-surface-hover">
                <Radio className="h-3.5 w-3.5 shrink-0 text-subdued" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body text-ink">{eventLabel(event.type)}</span>
                  <span className="block truncate font-ui-mono text-caption text-subdued">{event.type}</span>
                </span>
                <span className="shrink-0 text-caption text-secondary-text">{formatRelative(event.created)}</span>
              </Link>
            ))}
            {!events.data?.data.length && <p className="p-4 text-body text-subdued">No events yet.</p>}
          </div>
          {failing.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              {failing.map(endpoint => (
                <Link key={endpoint.id} href={`/dashboard/developers/webhooks/${endpoint.id}`} className="flex items-center justify-between gap-2 rounded-md bg-status-warning-bg px-3 py-2 text-body text-status-warning-fg">
                  <span className="truncate">{endpoint.url}</span>
                  {endpoint.status === 'disabled' ? <StatusBadge kind="webhook" status="disabled" /> : <Badge variant="warning">Failing</Badge>}
                </Link>
              ))}
            </div>
          )}
        </Section>
      </div>
    </div>
  )
}
