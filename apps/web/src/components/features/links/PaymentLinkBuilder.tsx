'use client'

import { Loader2, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { PreviewFrame } from '@/components/checkout/PreviewFrame'
import type { ThemeConfig, ThemeTemplate } from '@/components/checkout/model'
import { AssetPicker } from '@/components/features/AssetPicker'
import { useCreate } from '@/components/features/create/CreateProvider'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { Field, Segmented, SimpleSelect } from '@/components/shared/form'
import { Section } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { priceLabel } from '@/lib/pricing'
import { api, type RouterInputs } from '@/lib/trpc'

export type LinkDraft = {
  name: string
  lineItems: Array<{ price: string; quantity: number; adjustable: boolean }>
  allowPromotionCodes: boolean
  collect: { name: boolean; phone: boolean; address: 'none' | 'billing' | 'shipping'; terms: boolean }
  afterType: 'hosted' | 'redirect'
  afterUrl: string
  afterMessage: string
  allowedAssets: string[]
  themeId: string | null
  maxRedemptions: string
}

export const emptyLinkDraft = (): LinkDraft => ({ name: '', lineItems: [], allowPromotionCodes: false, collect: { name: false, phone: false, address: 'none', terms: false }, afterType: 'hosted', afterUrl: '', afterMessage: '', allowedAssets: [], themeId: null, maxRedemptions: '' })

export const draftToInput = (draft: LinkDraft): RouterInputs['checkout']['createLink'] => ({
  name: draft.name || undefined,
  lineItems: draft.lineItems.map(item => ({ price: item.price, quantity: item.quantity, adjustableQuantity: item.adjustable ? { enabled: true, minimum: 1, maximum: 99 } : undefined })),
  allowPromotionCodes: draft.allowPromotionCodes,
  collect: { ...draft.collect, email: true },
  afterCompletion: draft.afterType === 'redirect' ? { type: 'redirect', url: draft.afterUrl } : { type: 'hosted', message: draft.afterMessage || undefined },
  allowedAssets: draft.allowedAssets,
  themeId: draft.themeId,
  maxRedemptions: draft.maxRedemptions ? Number(draft.maxRedemptions) : null,
})

export const PaymentLinkBuilder = ({ draft, onChange, onSubmit, submitting, submitLabel }: { draft: LinkDraft; onChange: (draft: LinkDraft) => void; onSubmit: () => void; submitting: boolean; submitLabel: string }) => {
  const { store, livemode } = useDashboard()
  const create = useCreate()
  const prices = api.catalog.prices.useQuery({ active: true })
  const themes = api.branding.list.useQuery()
  const assets = api.wallets.paymentAssets.useQuery()
  const [pick, setPick] = useState('')
  const set = (patch: Partial<LinkDraft>) => onChange({ ...draft, ...patch })
  const selected = draft.lineItems.map(item => ({ item, price: prices.data?.find(price => price.id === item.price) })).filter(entry => entry.price)
  const hasRecurring = selected.some(entry => entry.price!.type === 'recurring')
  const theme = themes.data?.find(entry => entry.id === draft.themeId) ?? themes.data?.find(entry => entry.is_default)

  const previewInput = useMemo(
    () => ({
      store: { name: store?.name ?? 'Your business', logoUrl: store?.logoUrl, termsUrl: store?.termsUrl, privacyUrl: store?.privacyUrl },
      theme: { template: (theme?.template ?? 'stripe') as ThemeTemplate, config: (theme?.config ?? {}) as ThemeConfig },
      currency: selected[0]?.price!.currency ?? store?.defaultCurrency ?? 'USD',
      lines: selected.map(({ item, price }) => ({
        name: price!.product_name,
        image: price!.product_image ?? undefined,
        unitAmount: price!.unit_amount,
        quantity: item.quantity,
        adjustable: item.adjustable,
        customAmount: Boolean(price!.custom_unit_amount),
        recurring: price!.recurring ? { interval: price!.recurring.interval ?? 'month', intervalCount: price!.recurring.interval_count, trialDays: price!.recurring.trial_period_days ?? 0 } : null,
      })),
      collect: draft.collect,
      allowPromotionCodes: draft.allowPromotionCodes,
      assets: assets.data?.filter(asset => !draft.allowedAssets.length || draft.allowedAssets.includes(asset.code)),
      livemode,
    }),
    [store, theme, selected, draft.collect, draft.allowPromotionCodes, draft.allowedAssets, assets.data, livemode],
  )

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-[440px_minmax(0,1fr)]">
      <div className="flex flex-col">
        <Section title="Products" size="md" actions={<Button variant="ghost" size="sm" onClick={() => create.open('product', { onCreated: product => product.prices?.[0] && onChange({ ...draft, lineItems: [...draft.lineItems, { price: product.prices[0].id, quantity: 1, adjustable: false }] }) })}><Plus /> New product</Button>}>
          <div className="flex flex-col gap-2">
            {selected.map(({ item, price }, index) => (
              <div key={item.price} className="flex items-start gap-3 rounded-lg bg-white p-3 shadow-[0_0_0_1px_var(--border)]">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-body font-semibold text-ink">{price!.product_name}</div>
                  <div className="text-caption text-subdued">{priceLabel(price!)}</div>
                  {price!.unit_amount && price!.type !== 'recurring' && (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-1.5 text-caption text-copy">
                        Qty
                        <Input className="h-7 w-14" inputMode="numeric" value={String(item.quantity)} onChange={event => set({ lineItems: draft.lineItems.map((entry, position) => (position === index ? { ...entry, quantity: Math.max(1, Number(event.target.value.replace(/\D/g, '')) || 1) } : entry)) })} />
                      </label>
                      <label className="flex items-center gap-1.5 text-caption text-copy">
                        <Switch checked={item.adjustable} onCheckedChange={checked => set({ lineItems: draft.lineItems.map((entry, position) => (position === index ? { ...entry, adjustable: checked } : entry)) })} />
                        Customers can adjust quantity
                      </label>
                    </div>
                  )}
                </div>
                <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => set({ lineItems: draft.lineItems.filter((_, position) => position !== index) })}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            {!hasRecurring && (
              <SimpleSelect
                value={pick}
                onChange={value => {
                  setPick('')
                  if (!draft.lineItems.some(item => item.price === value)) set({ lineItems: [...draft.lineItems, { price: value, quantity: 1, adjustable: false }] })
                }}
                placeholder={prices.data?.length ? 'Add a product…' : 'Create a product first'}
                options={(prices.data ?? []).filter(price => !draft.lineItems.length || (price.type !== 'recurring' && price.currency === selected[0]?.price?.currency)).map(price => ({ value: price.id, label: `${price.product_name} · ${priceLabel(price)}` }))}
              />
            )}
            {hasRecurring && <p className="text-caption text-subdued">Subscription links contain a single recurring price.</p>}
          </div>
        </Section>

        <Section title="Options" size="md">
          <div className="flex flex-col gap-3">
            <Field label="Internal name" optional>
              <Input value={draft.name} onChange={event => set({ name: event.target.value })} placeholder="Instagram bio link" />
            </Field>
            <label className="flex items-center gap-2 text-body text-ink">
              <Switch checked={draft.allowPromotionCodes} onCheckedChange={checked => set({ allowPromotionCodes: checked })} /> Allow promotion codes
            </label>
            <label className="flex items-center gap-2 text-body text-ink">
              <Switch checked={draft.collect.name} onCheckedChange={checked => set({ collect: { ...draft.collect, name: checked } })} /> Collect customer name
            </label>
            <label className="flex items-center gap-2 text-body text-ink">
              <Switch checked={draft.collect.phone} onCheckedChange={checked => set({ collect: { ...draft.collect, phone: checked } })} /> Collect phone number
            </label>
            <label className="flex items-center gap-2 text-body text-ink">
              <Switch checked={draft.collect.terms} onCheckedChange={checked => set({ collect: { ...draft.collect, terms: checked } })} /> Require terms acceptance
            </label>
            <Field label="Address">
              <SimpleSelect value={draft.collect.address} onChange={value => set({ collect: { ...draft.collect, address: value as LinkDraft['collect']['address'] } })} options={[{ value: 'none', label: 'Don’t collect' }, { value: 'billing', label: 'Billing address' }, { value: 'shipping', label: 'Shipping address' }]} />
            </Field>
            <Field label="Limit the number of payments" optional>
              <Input inputMode="numeric" value={draft.maxRedemptions} onChange={event => set({ maxRedemptions: event.target.value.replace(/\D/g, '') })} placeholder="Unlimited" />
            </Field>
          </div>
        </Section>

        <Section title="After payment" size="md">
          <div className="flex flex-col gap-3">
            <Segmented value={draft.afterType} onChange={afterType => set({ afterType })} options={[{ value: 'hosted', label: 'Confirmation page' }, { value: 'redirect', label: 'Redirect to your site' }]} />
            {draft.afterType === 'redirect' ? (
              <Field label="Redirect URL">
                <Input value={draft.afterUrl} onChange={event => set({ afterUrl: event.target.value })} placeholder="https://example.com/thanks" />
              </Field>
            ) : (
              <Field label="Custom message" optional>
                <Textarea rows={2} value={draft.afterMessage} onChange={event => set({ afterMessage: event.target.value })} placeholder="Thanks! Your download link is on its way." />
              </Field>
            )}
          </div>
        </Section>

        <Section title="Checkout" size="md">
          <div className="flex flex-col gap-3">
            <Field label="Design">
              <SimpleSelect value={draft.themeId ?? 'default'} onChange={value => set({ themeId: value === 'default' ? null : value })} options={[{ value: 'default', label: 'Store default theme' }, ...(themes.data ?? []).map(entry => ({ value: entry.id, label: `${entry.name} (${entry.template})` }))]} />
            </Field>
            <Field label="Accepted crypto">
              <AssetPicker value={draft.allowedAssets} onChange={allowedAssets => set({ allowedAssets })} />
            </Field>
            {!assets.data?.length && <p className="text-caption text-status-warning-fg">No wallet in this mode: customers would see no payment method.</p>}
          </div>
        </Section>

        <div className="sticky bottom-0 -mx-1 flex justify-end gap-2 bg-white/90 px-1 py-3 backdrop-blur">
          <Button size="md" onClick={onSubmit} disabled={!draft.lineItems.length || submitting || (draft.afterType === 'redirect' && !draft.afterUrl)}>
            {submitting && <Loader2 className="animate-spin" />}
            {submitLabel}
          </Button>
        </div>
      </div>
      <div className="min-w-0 xl:sticky xl:top-[76px] xl:self-start">
        <div className="mb-2 text-body font-semibold text-ink">Preview</div>
        <PreviewFrame input={previewInput} height={620} />
      </div>
    </div>
  )
}
