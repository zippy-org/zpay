'use client'

import { AlertCircle, CheckCircle2, Clock3, ExternalLink, Loader2, Undo2 } from 'lucide-react'
import { useParams } from 'next/navigation'
import { useState } from 'react'
import { HostedCard, HostedShell } from '@/components/hosted/HostedShell'
import { AddressText, AssetIcon } from '@/components/shared/crypto'
import { Field } from '@/components/shared/form'
import { formatDate, formatMoney, fromUnix } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { api } from '@/lib/trpc'

const PLACEHOLDERS: Record<string, string> = { evm: '0x…', tron: 'T…', utxo: 'bc1… / 1… / 3…', solana: 'Solana address', ton: 'UQ… / EQ…', xrp: 'r…', stellar: 'G…', monero: '4… / 8…' }

const StatusPanel = ({ icon, tone, title, children }: { icon: React.ReactNode; tone: 'success' | 'info' | 'neutral' | 'danger'; title: string; children?: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-3 py-4 text-center">
    <span className={cn('flex h-12 w-12 items-center justify-center rounded-full', tone === 'success' && 'bg-status-success-bg text-status-success-fg', tone === 'info' && 'bg-status-info-bg text-status-info-fg', tone === 'neutral' && 'bg-surface-subdued text-secondary-text', tone === 'danger' && 'bg-status-danger-bg text-status-danger-fg')}>{icon}</span>
    <h2 className="text-heading font-bold text-ink">{title}</h2>
    {children && <div className="max-w-[380px] text-body text-copy">{children}</div>}
  </div>
)

export default function RefundClaimPage() {
  const { token } = useParams<{ token: string }>()
  const utils = api.useUtils()
  const query = api.public.refund.useQuery({ token }, { retry: false })
  const [asset, setAsset] = useState('')
  const [address, setAddress] = useState('')
  const [memo, setMemo] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const claim = api.public.claimRefund.useMutation({ onSuccess: () => utils.public.refund.invalidate({ token }) })

  if (query.isLoading)
    return (
      <HostedShell store={null}>
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </HostedShell>
    )
  if (!query.data)
    return (
      <HostedShell store={null}>
        <HostedCard>
          <StatusPanel icon={<AlertCircle />} tone="danger" title="Refund link not found">
            This link is invalid. Check the email you received or contact the merchant.
          </StatusPanel>
        </HostedCard>
      </HostedShell>
    )

  const { store, refund, invoice, assets, payout, livemode } = query.data
  const selected = assets.find(entry => entry.code === asset)
  const needsMemo = selected && ['xrp', 'stellar', 'ton'].includes(selected.family)
  const expired = refund.status === 'pending_claim' && refund.expires_at !== null && refund.expires_at * 1000 < Date.now()

  return (
    <HostedShell store={store} livemode={livemode}>
      <HostedCard>
        <div className="mb-6 flex flex-col gap-1 border-b border-border pb-6">
          <span className="text-body text-secondary-text">Refund from {store.name}</span>
          <span className="text-[32px] font-bold leading-10 tracking-tight text-ink tabular-nums">{formatMoney(refund.amount, refund.currency)}</span>
          <span className="text-caption text-subdued">
            For payment {invoice.number} of {formatMoney(invoice.amount, invoice.currency)} · {formatDate(fromUnix(invoice.created))}
          </span>
          {refund.note && <p className="mt-2 rounded-md bg-surface-subdued px-3 py-2 text-body text-copy">“{refund.note}”</p>}
        </div>

        {refund.status === 'sent' ? (
          <StatusPanel icon={<CheckCircle2 />} tone="success" title="Refund sent">
            {payout?.amount} {refund.asset?.split('_')[0]} was sent to <AddressText value={refund.destination_address ?? ''} className="text-body" />.
            {payout?.explorer_url && (
              <a href={payout.explorer_url} target="_blank" rel="noopener noreferrer" className="mt-3 flex items-center justify-center gap-1 font-semibold text-primary">
                View the transaction <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </StatusPanel>
        ) : refund.status === 'claimed' || refund.status === 'approved' ? (
          <StatusPanel icon={<Clock3 />} tone="info" title="Refund requested">
            {store.name} will send about {payout?.amount} {refund.asset?.split('_')[0]} to <AddressText value={refund.destination_address ?? ''} className="text-body" />. You will receive an email once it is on its way.
          </StatusPanel>
        ) : refund.status === 'canceled' || refund.status === 'failed' ? (
          <StatusPanel icon={<AlertCircle />} tone="neutral" title={refund.status === 'canceled' ? 'Refund canceled' : 'Refund failed'}>
            Contact {store.name}
            {store.supportEmail ? ` at ${store.supportEmail}` : ''} for help.
          </StatusPanel>
        ) : expired ? (
          <StatusPanel icon={<Clock3 />} tone="neutral" title="This link has expired">
            Contact {store.name}
            {store.supportEmail ? ` at ${store.supportEmail}` : ''} to receive a new refund link.
          </StatusPanel>
        ) : (
          <form
            className="flex flex-col gap-5"
            onSubmit={event => {
              event.preventDefault()
              claim.mutate({ token, asset, address, memo: memo || undefined })
            }}
          >
            <div>
              <div className="mb-2 text-body font-semibold text-ink">How do you want to receive it?</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {assets.map(entry => (
                  <button
                    key={entry.code}
                    type="button"
                    onClick={() => setAsset(entry.code)}
                    className={cn('flex items-center gap-2.5 rounded-lg bg-white px-3 py-2.5 text-left shadow-[0_0_0_1px_var(--border)] transition-shadow hover:shadow-[0_0_0_1px_var(--input)]', asset === entry.code && 'shadow-[0_0_0_2px_var(--brand)] hover:shadow-[0_0_0_2px_var(--brand)]')}
                  >
                    <AssetIcon symbol={entry.symbol} chain={entry.chain} size={26} />
                    <span className="min-w-0">
                      <span className="block text-body font-semibold text-ink">{entry.symbol}</span>
                      <span className="block truncate text-caption text-subdued">{entry.chainName}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {selected && (
              <>
                <Field label={`Your ${selected.symbol} address on ${selected.chainName}`} hint={`Only send-compatible ${selected.chainName} addresses. Sending to another network loses the funds.`}>
                  <Input className="font-ui-mono" autoComplete="off" spellCheck={false} value={address} onChange={event => setAddress(event.target.value.trim())} placeholder={PLACEHOLDERS[selected.family] ?? 'Address'} />
                </Field>
                {needsMemo && (
                  <Field label={selected.family === 'xrp' ? 'Destination tag' : 'Memo'} optional hint="Required if your address belongs to an exchange.">
                    <Input value={memo} onChange={event => setMemo(event.target.value)} />
                  </Field>
                )}
                <label className="flex items-start gap-2 text-body text-copy">
                  <Checkbox className="mt-0.5" checked={confirmed} onCheckedChange={checked => setConfirmed(checked === true)} />I control this address and it accepts {selected.symbol} on {selected.chainName}.
                </label>
              </>
            )}
            {claim.error && (
              <div className="flex items-start gap-2 rounded-md bg-status-danger-bg px-3 py-2 text-body text-status-danger-fg">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {claim.error.message}
              </div>
            )}
            <Button type="submit" size="lg" className="w-full" style={{ background: 'var(--brand)' }} disabled={!selected || !address || !confirmed || claim.isPending}>
              {claim.isPending ? <Loader2 className="animate-spin" /> : <Undo2 />}
              Claim my refund
            </Button>
            <p className="text-center text-caption text-subdued">The crypto amount is calculated at the exchange rate when you submit.{refund.expires_at ? ` Link valid until ${formatDate(fromUnix(refund.expires_at))}.` : ''}</p>
          </form>
        )}
      </HostedCard>
    </HostedShell>
  )
}
