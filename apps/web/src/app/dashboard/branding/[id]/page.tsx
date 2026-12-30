'use client'

import { GripVertical, Loader2, Plus, Star, Trash2 } from 'lucide-react'
import { useParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { ThemeConfig, ThemeTemplate } from '@/components/checkout/model'
import { PreviewFrame } from '@/components/checkout/PreviewFrame'
import { ThemeThumbnail } from '@/components/features/branding/ThemeThumbnail'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { ColorField } from '@/components/shared/ColorField'
import { ImageUpload } from '@/components/shared/ImageUpload'
import { Field, FormGrid, Segmented, SimpleSelect } from '@/components/shared/form'
import { EmptyState, PageHeader } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { api } from '@/lib/trpc'

type CustomField = ThemeConfig['fields']['customFields'][number]

const TEMPLATES: Array<{ value: ThemeTemplate; label: string; description: string }> = [
  { value: 'stripe', label: 'Two-column', description: 'Order summary on the left, payment on the right.' },
  { value: 'shopify', label: 'Full page', description: 'E-commerce layout with sticky summary.' },
  { value: 'minimal', label: 'Centered card', description: 'Compact, perfect for donations and tips.' },
]
const FONTS = [
  { value: 'system', label: 'System (fastest)' },
  { value: 'inter', label: 'Inter' },
  { value: 'jakarta', label: 'Plus Jakarta Sans' },
  { value: 'roboto', label: 'Roboto' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Monospace' },
]
const LOCALES = [
  { value: 'auto', label: 'Browser language' },
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
  { value: 'de', label: 'Deutsch' },
  { value: 'pt', label: 'Português' },
  { value: 'it', label: 'Italiano' },
]

const Toggle = ({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void }) => (
  <label className="flex items-start justify-between gap-4 py-1">
    <span>
      <span className="block text-body text-ink">{label}</span>
      {hint && <span className="block text-caption text-subdued">{hint}</span>}
    </span>
    <Switch checked={checked} onCheckedChange={onChange} />
  </label>
)

const CustomFieldsEditor = ({ value, onChange }: { value: CustomField[]; onChange: (value: CustomField[]) => void }) => {
  const update = (index: number, patch: Partial<CustomField>) => onChange(value.map((field, position) => (position === index ? { ...field, ...patch } : field)))
  return (
    <div className="flex flex-col gap-2">
      {value.map((field, index) => (
        <div key={index} className="flex flex-col gap-2 rounded-md bg-surface-subdued p-3">
          <div className="flex items-center gap-2">
            <GripVertical className="h-4 w-4 shrink-0 text-disabled" />
            <Input value={field.label} onChange={event => update(index, { label: event.target.value, key: event.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || `field_${index + 1}` })} placeholder="Label (e.g. Discord username)" />
            <Button variant="ghost" size="icon-sm" aria-label="Remove field" onClick={() => onChange(value.filter((_, position) => position !== index))}>
              <Trash2 />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 pl-6">
            <Segmented value={field.type} onChange={type => update(index, { type })} options={[{ value: 'text', label: 'Text' }, { value: 'number', label: 'Number' }, { value: 'dropdown', label: 'Dropdown' }]} />
            <label className="flex items-center gap-2 text-caption text-copy">
              <Switch checked={field.required} onCheckedChange={required => update(index, { required })} /> Required
            </label>
          </div>
          {field.type === 'dropdown' && <Input className="ml-6 w-auto" value={field.options.join(', ')} onChange={event => update(index, { options: event.target.value.split(',').map(option => option.trim()).filter(Boolean) })} placeholder="Options, comma separated" />}
        </div>
      ))}
      {value.length < 5 && (
        <Button variant="outline" size="sm" className="self-start" onClick={() => onChange([...value, { key: `field_${value.length + 1}`, label: '', type: 'text', required: false, options: [] }])}>
          <Plus /> Add a field
        </Button>
      )}
    </div>
  )
}

export default function ThemeEditorPage() {
  const { id } = useParams<{ id: string }>()
  const { store, livemode } = useDashboard()
  const utils = api.useUtils()
  const theme = api.branding.get.useQuery({ id })
  const prices = api.catalog.prices.useQuery({ active: true })
  const assets = api.wallets.paymentAssets.useQuery()
  const [name, setName] = useState('')
  const [template, setTemplate] = useState<ThemeTemplate>('stripe')
  const [config, setConfig] = useState<ThemeConfig | null>(null)
  const [locale, setLocale] = useState('auto')
  useEffect(() => {
    if (!theme.data) return
    setName(theme.data.name)
    setTemplate(theme.data.template as ThemeTemplate)
    setConfig(theme.data.config as ThemeConfig)
  }, [theme.data])
  const save = api.branding.update.useMutation({ onSuccess: async () => (await utils.branding.invalidate(), toast.success('Theme saved', { description: 'Live on every checkout that uses it.' })) })
  const setDefault = api.branding.setDefault.useMutation({ onSuccess: async () => (await utils.branding.invalidate(), toast.success('Now the default theme')) })

  const set = <K extends keyof ThemeConfig>(key: K, patch: Partial<ThemeConfig[K]>) => setConfig(current => (current ? { ...current, [key]: { ...(current[key] as object), ...patch } } : current))
  const setRoot = (patch: Partial<ThemeConfig>) => setConfig(current => (current ? { ...current, ...patch } : current))

  const sampleLines = useMemo(() => {
    const oneTime = (prices.data ?? []).filter(price => price.type !== 'recurring' && price.unit_amount).slice(0, 2)
    return oneTime.length
      ? oneTime.map(price => ({ name: price.product_name, image: price.product_image ?? undefined, unitAmount: price.unit_amount, quantity: 1 }))
      : [
          { name: 'Pro plan (annual)', unitAmount: '190.00', quantity: 1 },
          { name: 'Priority support', unitAmount: '29.00', quantity: 1 },
        ]
  }, [prices.data])

  const previewInput = useMemo(
    () =>
      config && {
        store: { name: config.brand.name || store?.name || 'Your business', logoUrl: config.brand.logoUrl || store?.logoUrl, iconUrl: config.brand.iconUrl || store?.iconUrl, brandColor: store?.brandColor, supportEmail: store?.supportEmail, termsUrl: config.fields.termsUrl || store?.termsUrl, privacyUrl: store?.privacyUrl },
        theme: { template, config },
        currency: prices.data?.[0]?.currency ?? store?.defaultCurrency ?? 'USD',
        lines: sampleLines,
        allowPromotionCodes: true,
        assets: assets.data?.length ? assets.data : undefined,
        livemode,
        locale,
      },
    [config, template, store, sampleLines, prices.data, assets.data, livemode, locale],
  )

  if (theme.isLoading || (theme.data && !config)) return <Skeleton className="h-[640px] w-full" />
  if (!theme.data || !config || !previewInput) return <EmptyState title="Theme not found" />
  const dirty = name !== theme.data.name || template !== theme.data.template || JSON.stringify(config) !== JSON.stringify(theme.data.config)

  return (
    <>
      <PageHeader
        breadcrumb={{ label: 'Checkout design', href: '/dashboard/branding' }}
        title={name || 'Untitled theme'}
        titleAdornment={theme.data.is_default ? <Badge variant="info">Default</Badge> : undefined}
        actions={
          <>
            {!theme.data.is_default && (
              <Button variant="outline" onClick={() => setDefault.mutate({ id })}>
                <Star /> Make default
              </Button>
            )}
            <Button variant="outline" disabled={!dirty} onClick={() => (setName(theme.data!.name), setTemplate(theme.data!.template as ThemeTemplate), setConfig(theme.data!.config as ThemeConfig))}>
              Discard
            </Button>
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate({ id, name, template, config })}>
              {save.isPending && <Loader2 className="animate-spin" />}
              Save theme
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[400px_minmax(0,1fr)]">
        <Tabs defaultValue="style" className="min-w-0">
          <TabsList className="mb-4">
            <TabsTrigger value="style">Style</TabsTrigger>
            <TabsTrigger value="content">Content</TabsTrigger>
            <TabsTrigger value="fields">Fields</TabsTrigger>
            <TabsTrigger value="payment">Payment</TabsTrigger>
          </TabsList>

          <TabsContent value="style" className="flex flex-col gap-5">
            <Field label="Theme name">
              <Input value={name} onChange={event => setName(event.target.value)} />
            </Field>
            <Field label="Layout">
              <div className="grid grid-cols-3 gap-2">
                {TEMPLATES.map(entry => (
                  <button key={entry.value} type="button" onClick={() => setTemplate(entry.value)} title={entry.description} className={cn('overflow-hidden rounded-md bg-white text-left shadow-[0_0_0_1px_var(--border)] transition-shadow', template === entry.value && 'shadow-[0_0_0_2px_var(--primary)]')}>
                    <ThemeThumbnail template={entry.value} config={config} />
                    <span className="block px-2 py-1.5 text-caption font-semibold text-ink">{entry.label}</span>
                  </button>
                ))}
              </div>
            </Field>
            <FormGrid>
              <Field label="Accent">
                <ColorField value={config.colors.accent} onChange={accent => set('colors', { accent })} />
              </Field>
              <Field label="Button text">
                <ColorField value={config.colors.buttonText} onChange={buttonText => set('colors', { buttonText })} />
              </Field>
              <Field label={template === 'stripe' ? 'Summary panel' : 'Background'}>
                <ColorField value={config.colors.background} onChange={background => set('colors', { background })} />
              </Field>
              <Field label="Font">
                <SimpleSelect value={config.font} onChange={font => setRoot({ font: font as ThemeConfig['font'] })} options={FONTS} />
              </Field>
            </FormGrid>
            <Field label="Appearance">
              <Segmented value={config.appearance} onChange={appearance => setRoot({ appearance })} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'auto', label: 'Follow device' }]} />
            </Field>
            <Field label="Corners">
              <Segmented value={config.radius} onChange={radius => setRoot({ radius })} options={[{ value: 'none', label: 'Square' }, { value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Round' }]} />
            </Field>
            <Toggle label="Show product images" checked={config.layout.showLineItemImages} onChange={showLineItemImages => set('layout', { showLineItemImages })} />
            {template !== 'minimal' && (
              <Field label="Order summary position">
                <Segmented value={config.layout.summaryPosition} onChange={summaryPosition => set('layout', { summaryPosition })} options={[{ value: 'auto', label: template === 'stripe' ? 'Default (left)' : 'Default (right)' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]} />
              </Field>
            )}
          </TabsContent>

          <TabsContent value="content" className="flex flex-col gap-4">
            <p className="text-caption text-subdued">Leave empty to use your store brand and the translated defaults.</p>
            <FormGrid>
              <Field label="Brand name override" optional>
                <Input value={config.brand.name} onChange={event => set('brand', { name: event.target.value })} placeholder={store?.name} />
              </Field>
              <Field label="Logo override" optional>
                <ImageUpload value={config.brand.logoUrl} onChange={logoUrl => set('brand', { logoUrl })} />
              </Field>
            </FormGrid>
            <Field label="Headline" optional>
              <Input value={config.content.headline} onChange={event => set('content', { headline: event.target.value })} placeholder={`Pay ${store?.name ?? ''}`} />
            </Field>
            <Field label="Description" optional>
              <Textarea rows={2} value={config.content.description} onChange={event => set('content', { description: event.target.value })} />
            </Field>
            <Field label="Highlight" optional hint="Short reassurance under the total, e.g. “30-day money-back guarantee”.">
              <Input value={config.content.policyHighlight} onChange={event => set('content', { policyHighlight: event.target.value })} />
            </Field>
            <Field label="Footer text" optional>
              <Textarea rows={2} value={config.content.footerText} onChange={event => set('content', { footerText: event.target.value })} />
            </Field>
            <Field label="Success message" optional>
              <Textarea rows={2} value={config.content.successMessage} onChange={event => set('content', { successMessage: event.target.value })} placeholder="Thanks! A receipt is on its way to your inbox." />
            </Field>
          </TabsContent>

          <TabsContent value="fields" className="flex flex-col gap-4">
            <p className="text-caption text-subdued">Email is always collected for receipts. These apply to every checkout using this theme.</p>
            <Toggle label="Full name" checked={config.fields.collectName} onChange={collectName => set('fields', { collectName })} />
            <Toggle label="Phone number" checked={config.fields.collectPhone} onChange={collectPhone => set('fields', { collectPhone })} />
            <Field label="Address">
              <Segmented value={config.fields.collectAddress} onChange={collectAddress => set('fields', { collectAddress })} options={[{ value: 'none', label: 'None' }, { value: 'billing', label: 'Billing' }, { value: 'shipping', label: 'Shipping' }]} />
            </Field>
            <Toggle label="Require terms acceptance" checked={config.fields.requireTerms} onChange={requireTerms => set('fields', { requireTerms })} />
            {config.fields.requireTerms && (
              <Field label="Terms URL" optional hint="Defaults to the terms URL of your brand.">
                <Input value={config.fields.termsUrl} onChange={event => set('fields', { termsUrl: event.target.value })} placeholder={store?.termsUrl || 'https://example.com/terms'} />
              </Field>
            )}
            <Field label="Custom fields" hint="Up to 5. Values are sent in webhooks under customer_details.customFields.">
              <CustomFieldsEditor value={config.fields.customFields} onChange={customFields => set('fields', { customFields })} />
            </Field>
          </TabsContent>

          <TabsContent value="payment" className="flex flex-col gap-3">
            <Toggle label="Rate lock countdown" hint="Shows how long the quoted crypto amount stays valid." checked={config.checkout.showRateTimer} onChange={showRateTimer => set('checkout', { showRateTimer })} />
            <Toggle label="Network fee estimate" hint="Helps customers pick the cheapest network." checked={config.checkout.showNetworkFee} onChange={showNetworkFee => set('checkout', { showNetworkFee })} />
            <Toggle label="Pay with browser wallet" hint="MetaMask, Rabby, Coinbase Wallet… one click on EVM chains." checked={config.checkout.browserWallets} onChange={browserWallets => set('checkout', { browserWallets })} />
            <Toggle label="“Powered by ZPay”" checked={config.checkout.showPoweredBy} onChange={showPoweredBy => set('checkout', { showPoweredBy })} />
            <Field label="Featured crypto (shown first)">
              <div className="flex flex-wrap gap-1.5">
                {(assets.data ?? []).map(asset => {
                  const on = config.checkout.featuredAssets.includes(asset.code)
                  return (
                    <button key={asset.code} type="button" aria-pressed={on} onClick={() => set('checkout', { featuredAssets: on ? config.checkout.featuredAssets.filter(code => code !== asset.code) : [...config.checkout.featuredAssets, asset.code].slice(0, 12) })} className={cn('rounded-full px-2.5 py-1 text-caption font-semibold shadow-[0_0_0_1px_var(--border)]', on ? 'bg-status-info-bg text-primary shadow-[0_0_0_1px_var(--primary)]' : 'bg-white text-secondary-text')}>
                      {asset.symbol} · {asset.chainName}
                    </button>
                  )
                })}
                {!assets.data?.length && <span className="text-caption text-subdued">Add a wallet to choose featured assets.</span>}
              </div>
            </Field>
          </TabsContent>
        </Tabs>

        <div className="min-w-0 xl:sticky xl:top-[76px] xl:self-start">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-body font-semibold text-ink">Live preview</span>
            <SimpleSelect value={locale} onChange={setLocale} options={LOCALES} className="w-[170px]" />
          </div>
          <PreviewFrame input={previewInput} height={680} />
        </div>
      </div>
    </>
  )
}
