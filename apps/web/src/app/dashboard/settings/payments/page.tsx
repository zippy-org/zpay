'use client'

import { Loader2, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AssetPicker } from '@/components/features/AssetPicker'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { Field, FormGrid, SimpleSelect } from '@/components/shared/form'
import { PageHeader, Section } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { api, type RouterOutputs } from '@/lib/trpc'

type Settings = NonNullable<RouterOutputs['stores']['current']>['settings']

const Card = ({ children }: { children: React.ReactNode }) => <div className="flex flex-col gap-4 rounded-lg bg-white p-5 shadow-[0_0_0_1px_var(--border)]">{children}</div>

/** Keeps the typed text ("0.", "1.2") while exposing a number to the form. */
const NumberInput = ({ value, onChange, suffix, step }: { value: number; onChange: (value: number) => void; suffix?: string; step?: 'decimal' }) => {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(current => (Number(current) === value ? current : String(value))), [value])
  return (
    <div className="flex items-center gap-2">
      <Input
        inputMode={step === 'decimal' ? 'decimal' : 'numeric'}
        value={text}
        onChange={event => {
          const next = event.target.value.replace(',', '.').replace(step === 'decimal' ? /[^0-9.]/g : /\D/g, '')
          setText(next)
          onChange(Number(next) || 0)
        }}
      />
      {suffix && <span className="shrink-0 text-body text-secondary-text">{suffix}</span>}
    </div>
  )
}

const Toggle = ({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (value: boolean) => void }) => (
  <label className="flex items-start justify-between gap-6">
    <span>
      <span className="block text-body font-semibold text-ink">{label}</span>
      <span className="block text-caption text-secondary-text">{hint}</span>
    </span>
    <Switch checked={checked} onCheckedChange={onChange} />
  </label>
)

export default function PaymentSettingsPage() {
  const { store } = useDashboard()
  const utils = api.useUtils()
  const wallets = api.wallets.list.useQuery()
  const registry = api.wallets.registry.useQuery()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [rateDraft, setRateDraft] = useState({ symbol: '', price: '' })
  useEffect(() => {
    if (store) setSettings(store.settings)
  }, [store])
  const save = api.stores.updateSettings.useMutation({ onSuccess: async () => (await utils.stores.invalidate(), toast.success('Payment rules saved', { description: 'They apply to new invoices and checkouts.' })) })
  const chains = useMemo(() => [...new Set((wallets.data ?? []).map(wallet => wallet.chain))].map(id => registry.data?.chains.find(chain => chain.id === id)).filter(Boolean), [wallets.data, registry.data])

  if (!settings || !store) return <Skeleton className="h-[600px] w-full" />
  const set = (patch: Partial<Settings>) => setSettings(current => (current ? { ...current, ...patch } : current))
  const dirty = JSON.stringify(settings) !== JSON.stringify(store.settings)
  const network = store.livemode ? 'mainnet' : 'testnet'

  return (
    <>
      <PageHeader
        breadcrumb={{ label: 'Settings', href: '/dashboard/settings' }}
        title="Payment rules"
        description="How invoices are priced, how long customers have to pay, and when a payment counts as final."
        actions={
          <>
            <Button variant="outline" disabled={!dirty} onClick={() => setSettings(store.settings)}>
              Discard
            </Button>
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate(settings)}>
              {save.isPending && <Loader2 className="animate-spin" />}
              Save changes
            </Button>
          </>
        }
      />
      <div className="max-w-[820px]">
        <Section title="Invoices" size="md">
          <Card>
            <FormGrid>
              <Field label="Time to pay" hint="How long an invoice or checkout accepts payments.">
                <NumberInput value={settings.invoiceExpirationMinutes} onChange={invoiceExpirationMinutes => set({ invoiceExpirationMinutes })} suffix="minutes" />
              </Field>
              <Field label="Rate lock" hint="How long a crypto quote keeps its exchange rate.">
                <NumberInput value={settings.rateLockMinutes} onChange={rateLockMinutes => set({ rateLockMinutes })} suffix="minutes" />
              </Field>
              <Field label="Late payment window" hint="Payments arriving after expiration are still credited (flagged “paid late”).">
                <NumberInput value={settings.monitoringMinutes} onChange={monitoringMinutes => set({ monitoringMinutes })} suffix="minutes" />
              </Field>
              <Field label="Underpayment tolerance" hint="Accept slightly short payments (wallet fees, rounding).">
                <NumberInput step="decimal" value={settings.underpaymentToleranceBps / 100} onChange={value => set({ underpaymentToleranceBps: Math.round(value * 100) })} suffix="%" />
              </Field>
            </FormGrid>
            <Field label="Overpayments">
              <SimpleSelect
                value={settings.overpaymentPolicy}
                onChange={overpaymentPolicy => set({ overpaymentPolicy: overpaymentPolicy as Settings['overpaymentPolicy'] })}
                options={[
                  { value: 'credit_balance', label: 'Credit the customer balance (used for future invoices)' },
                  { value: 'refund', label: 'Create a refund the customer can claim' },
                  { value: 'keep', label: 'Keep the extra amount' },
                ]}
              />
            </Field>
          </Card>
        </Section>

        <Section title="Checkout" size="md">
          <Card>
            <Field label="Crypto offered at checkout" hint="Leave everything unselected to offer every asset of your enabled wallets.">
              <AssetPicker value={settings.enabledAssets} onChange={enabledAssets => set({ enabledAssets })} />
            </Field>
            <FormGrid>
              <Field label="Default language">
                <SimpleSelect value={settings.defaultLocale} onChange={defaultLocale => set({ defaultLocale })} options={[{ value: 'auto', label: 'Customer’s browser' }, { value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }, { value: 'es', label: 'Español' }, { value: 'de', label: 'Deutsch' }, { value: 'pt', label: 'Português' }, { value: 'it', label: 'Italiano' }]} />
              </Field>
            </FormGrid>
            <Toggle label="Require an email" hint="Needed for receipts, refunds and subscriptions." checked={settings.requireEmail} onChange={requireEmail => set({ requireEmail })} />
            <Toggle label="Email receipts" hint="Customers receive a receipt once the payment is confirmed." checked={settings.sendReceipts} onChange={sendReceipts => set({ sendReceipts })} />
            <Toggle label="“Powered by ZPay”" hint="Shown in the checkout footer (themes can also hide it)." checked={settings.showPoweredBy} onChange={showPoweredBy => set({ showPoweredBy })} />
          </Card>
        </Section>

        <Section title="Exchange rates" size="md" description="Rates come from several public sources (median). Add a margin or set your own price for any symbol.">
          <Card>
            <Field label="Rate margin" hint="Added to every quote, e.g. to cover conversion costs.">
              <NumberInput step="decimal" value={settings.rateSpreadPercent} onChange={rateSpreadPercent => set({ rateSpreadPercent })} suffix="%" />
            </Field>
            <Field label={`Manual rates (price of 1 unit in ${store.defaultCurrency})`} hint="Override market prices, e.g. for a custom token without a market.">
              <div className="flex flex-col gap-2">
                {Object.entries(settings.manualRates).map(([symbol, price]) => (
                  <div key={symbol} className="flex items-center gap-2">
                    <span className="w-24 font-ui-mono text-body font-semibold text-ink">{symbol}</span>
                    <Input className="max-w-[200px]" value={price} onChange={event => set({ manualRates: { ...settings.manualRates, [symbol]: event.target.value.replace(',', '.') } })} />
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${symbol}`} onClick={() => set({ manualRates: Object.fromEntries(Object.entries(settings.manualRates).filter(([key]) => key !== symbol)) })}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <Input className="w-24 font-ui-mono" value={rateDraft.symbol} onChange={event => setRateDraft({ ...rateDraft, symbol: event.target.value.toUpperCase().replace(/[^A-Z0-9.]/g, '') })} placeholder="EURC" />
                  <Input className="max-w-[200px]" inputMode="decimal" value={rateDraft.price} onChange={event => setRateDraft({ ...rateDraft, price: event.target.value.replace(',', '.') })} placeholder="1.08" />
                  <Button variant="outline" size="sm" disabled={!rateDraft.symbol || !Number(rateDraft.price)} onClick={() => (set({ manualRates: { ...settings.manualRates, [rateDraft.symbol]: rateDraft.price } }), setRateDraft({ symbol: '', price: '' }))}>
                    <Plus /> Add
                  </Button>
                </div>
              </div>
            </Field>
          </Card>
        </Section>

        <Section title="Confirmations" size="md" description="Blocks required before a payment is final. Leave empty to use each wallet’s setting or the network default.">
          <Card>
            {chains.length ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {chains.map(chain => (
                  <Field key={chain!.id} label={chain!.name}>
                    <div className="flex items-center gap-2">
                      <Input
                        inputMode="numeric"
                        value={settings.confirmations[chain!.id] === undefined ? '' : String(settings.confirmations[chain!.id])}
                        placeholder={String(chain!.defaultConfirmations[network])}
                        onChange={event => {
                          const raw = event.target.value.replace(/\D/g, '')
                          const next = { ...settings.confirmations }
                          if (raw === '') delete next[chain!.id]
                          else next[chain!.id] = Number(raw)
                          set({ confirmations: next })
                        }}
                      />
                      <span className="shrink-0 text-caption text-secondary-text">≈ {Math.max(1, Math.round(((settings.confirmations[chain!.id] ?? chain!.defaultConfirmations[network]) * chain!.blockTimeSec) / 60))} min</span>
                    </div>
                  </Field>
                ))}
              </div>
            ) : (
              <p className="text-body text-subdued">Add a wallet to tune confirmations per chain.</p>
            )}
            <Toggle label="Recycle unused addresses" hint="Addresses of expired, unpaid invoices are reused, keeping xpub wallets within their gap limit." checked={settings.recycleAddresses} onChange={recycleAddresses => set({ recycleAddresses })} />
          </Card>
        </Section>

        <Section title="Subscriptions & refunds" size="md">
          <Card>
            <FormGrid>
              <Field label="Renewal invoice sent" hint="Days before the period ends.">
                <NumberInput value={settings.renewalLeadDays} onChange={renewalLeadDays => set({ renewalLeadDays })} suffix="days before" />
              </Field>
              <Field label="Grace period" hint="Past-due subscriptions are canceled after this delay.">
                <NumberInput value={settings.subscriptionGraceDays} onChange={subscriptionGraceDays => set({ subscriptionGraceDays })} suffix="days" />
              </Field>
              <Field label="Refund claim links valid for">
                <NumberInput value={settings.refundClaimDays} onChange={refundClaimDays => set({ refundClaimDays })} suffix="days" />
              </Field>
            </FormGrid>
          </Card>
        </Section>
      </div>
    </>
  )
}
