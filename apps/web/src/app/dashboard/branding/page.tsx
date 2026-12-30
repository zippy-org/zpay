'use client'

import { Copy, Loader2, MoreHorizontal, Palette, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ThemeThumbnail } from '@/components/features/branding/ThemeThumbnail'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { ColorField } from '@/components/shared/ColorField'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { ImageUpload } from '@/components/shared/ImageUpload'
import { Field, FormGrid } from '@/components/shared/form'
import { PageHeader, Section } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/trpc'

const TEMPLATE_LABELS: Record<string, string> = { stripe: 'Two-column (Stripe)', shopify: 'Full page (Shopify)', minimal: 'Centered card' }

const BrandForm = () => {
  const { store } = useDashboard()
  const utils = api.useUtils()
  const [form, setForm] = useState({ name: '', logoUrl: '', iconUrl: '', brandColor: '#8544FA', supportEmail: '', supportUrl: '', websiteUrl: '', termsUrl: '', privacyUrl: '' })
  useEffect(() => {
    if (store) setForm({ name: store.name, logoUrl: store.logoUrl, iconUrl: store.iconUrl, brandColor: store.brandColor || '#8544FA', supportEmail: store.supportEmail, supportUrl: store.supportUrl, websiteUrl: store.websiteUrl, termsUrl: store.termsUrl, privacyUrl: store.privacyUrl })
  }, [store])
  const save = api.stores.update.useMutation({ onSuccess: async () => (await utils.stores.invalidate(), toast.success('Brand saved', { description: 'Checkouts, emails, refund pages and the billing portal use it.' })) })
  const set = (patch: Partial<typeof form>) => setForm(current => ({ ...current, ...patch }))
  const dirty = store && (Object.keys(form) as Array<keyof typeof form>).some(key => (form[key] ?? '') !== ((store as Record<string, unknown>)[key] ?? '') && !(key === 'brandColor' && !store.brandColor && form.brandColor === '#8544FA'))
  return (
    <div className="flex flex-col gap-5 rounded-lg bg-white p-5 shadow-[0_0_0_1px_var(--border)]">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[1fr_120px]">
        <Field label="Logo" hint="Wide format, transparent PNG or SVG, shown on checkouts and emails.">
          <ImageUpload value={form.logoUrl} onChange={logoUrl => set({ logoUrl })} />
        </Field>
        <Field label="Icon" hint="Square, used as favicon.">
          <ImageUpload value={form.iconUrl} onChange={iconUrl => set({ iconUrl })} square />
        </Field>
      </div>
      <FormGrid>
        <Field label="Public business name">
          <Input value={form.name} onChange={event => set({ name: event.target.value })} />
        </Field>
        <Field label="Brand color" hint="Accents on refund pages, portal and emails.">
          <ColorField value={form.brandColor} onChange={brandColor => set({ brandColor })} />
        </Field>
        <Field label="Support email" optional>
          <Input type="email" value={form.supportEmail} onChange={event => set({ supportEmail: event.target.value })} placeholder="support@example.com" />
        </Field>
        <Field label="Support page" optional>
          <Input value={form.supportUrl} onChange={event => set({ supportUrl: event.target.value })} placeholder="https://example.com/help" />
        </Field>
        <Field label="Website" optional>
          <Input value={form.websiteUrl} onChange={event => set({ websiteUrl: event.target.value })} placeholder="https://example.com" />
        </Field>
        <Field label="Terms of service" optional>
          <Input value={form.termsUrl} onChange={event => set({ termsUrl: event.target.value })} placeholder="https://example.com/terms" />
        </Field>
        <Field label="Privacy policy" optional>
          <Input value={form.privacyUrl} onChange={event => set({ privacyUrl: event.target.value })} placeholder="https://example.com/privacy" />
        </Field>
      </FormGrid>
      <div className="flex justify-end">
        <Button disabled={!dirty || !form.name.trim() || save.isPending} onClick={() => save.mutate(form)}>
          {save.isPending && <Loader2 className="animate-spin" />}
          Save brand
        </Button>
      </div>
    </div>
  )
}

export default function BrandingPage() {
  const router = useRouter()
  const confirm = useConfirm()
  const utils = api.useUtils()
  const themes = api.branding.list.useQuery()
  const presets = api.branding.presets.useQuery()
  const [creating, setCreating] = useState(false)
  const refresh = () => utils.branding.invalidate()
  const create = api.branding.create.useMutation({ onSuccess: theme => (refresh(), router.push(`/dashboard/branding/${theme.id}`)) })
  const setDefault = api.branding.setDefault.useMutation({ onSuccess: async () => (await refresh(), toast.success('Default theme updated')) })
  const duplicate = api.branding.duplicate.useMutation({ onSuccess: async () => (await refresh(), toast.success('Theme duplicated')) })
  const remove = api.branding.delete.useMutation({ onSuccess: async () => (await refresh(), toast.success('Theme deleted')) })

  return (
    <>
      <PageHeader title="Checkout design" description="Your brand and the look of every hosted checkout, payment link and invoice page." />
      <Section title="Brand" size="md">
        <BrandForm />
      </Section>
      <Section title="Checkout themes" size="md" description="The default theme applies everywhere; payment links and API checkouts can pick another one." actions={<Button onClick={() => setCreating(true)}><Plus /> New theme</Button>}>
        {themes.isLoading ? (
          <Skeleton className="h-56 w-full" />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {themes.data?.map(theme => (
              <div key={theme.id} className="group flex flex-col overflow-hidden rounded-lg bg-white shadow-[0_0_0_1px_var(--border)] transition-shadow hover:shadow-[0_0_0_1px_var(--input),0_4px_12px_rgba(0,0,0,0.06)]">
                <Link href={`/dashboard/branding/${theme.id}`} className="block border-b border-border">
                  <ThemeThumbnail template={theme.template} config={theme.config as never} />
                </Link>
                <div className="flex items-center justify-between gap-2 p-3">
                  <Link href={`/dashboard/branding/${theme.id}`} className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-body font-semibold text-ink">{theme.name}</span>
                      {theme.is_default && <Badge variant="info">Default</Badge>}
                    </span>
                    <span className="block text-caption text-subdued">{TEMPLATE_LABELS[theme.template] ?? theme.template}</span>
                  </Link>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label="Theme actions">
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => router.push(`/dashboard/branding/${theme.id}`)}>
                        <Pencil /> Edit
                      </DropdownMenuItem>
                      {!theme.is_default && (
                        <DropdownMenuItem onSelect={() => setDefault.mutate({ id: theme.id })}>
                          <Star /> Make default
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onSelect={() => duplicate.mutate({ id: theme.id })}>
                        <Copy /> Duplicate
                      </DropdownMenuItem>
                      {!theme.is_default && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onSelect={async () => (await confirm({ title: `Delete “${theme.name}”?`, description: 'Payment links using it fall back to the default theme.', confirmLabel: 'Delete theme', destructive: true })) && remove.mutate({ id: theme.id })}>
                            <Trash2 /> Delete
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-[760px]">
          <DialogHeader>
            <DialogTitle>Start from a template</DialogTitle>
            <DialogDescription>Everything is customizable afterwards: colors, fonts, fields, texts.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {presets.data?.map(preset => (
              <button key={preset.key} type="button" disabled={create.isPending} onClick={() => create.mutate({ name: preset.name, template: preset.template, presetKey: preset.key })} className="flex flex-col overflow-hidden rounded-lg bg-white text-left shadow-[0_0_0_1px_var(--border)] transition-shadow hover:shadow-[0_0_0_2px_var(--primary)] disabled:opacity-60">
                <ThemeThumbnail template={preset.template} config={preset.config} className="border-b border-border" />
                <span className="flex items-center gap-1.5 p-2.5 text-body font-semibold text-ink">
                  <Palette className="h-3.5 w-3.5 text-subdued" />
                  {preset.name}
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
