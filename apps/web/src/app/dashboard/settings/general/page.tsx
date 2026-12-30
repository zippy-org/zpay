'use client'

import { Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { CURRENCIES } from '@/components/features/create/CreateInvoiceDialog'
import { useCan, useDashboard } from '@/components/layout/shell/DashboardContext'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { Field, FormGrid, SimpleSelect } from '@/components/shared/form'
import { PageHeader, Section } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'

const TIMEZONES = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC', 'Europe/Paris', 'America/New_York']

export default function GeneralSettingsPage() {
  const { store } = useDashboard()
  const router = useRouter()
  const confirm = useConfirm()
  const canDelete = useCan('store:delete')
  const utils = api.useUtils()
  const [form, setForm] = useState({ name: '', defaultCurrency: 'USD', timezone: 'UTC', statementDescriptor: '' })
  useEffect(() => {
    if (store) setForm({ name: store.name, defaultCurrency: store.defaultCurrency, timezone: store.timezone, statementDescriptor: store.statementDescriptor })
  }, [store])
  const save = api.stores.update.useMutation({ onSuccess: async () => (await utils.stores.invalidate(), await utils.auth.me.invalidate(), toast.success('Business details saved')) })
  const archive = api.stores.archive.useMutation({ onSuccess: async () => (await utils.invalidate(), toast.success('Store archived'), router.push('/dashboard')) })
  const dirty = store && (form.name !== store.name || form.defaultCurrency !== store.defaultCurrency || form.timezone !== store.timezone || form.statementDescriptor !== store.statementDescriptor)
  return (
    <>
      <PageHeader breadcrumb={{ label: 'Settings', href: '/dashboard/settings' }} title="Business details" />
      <div className="max-w-[760px]">
        <Section title="Business" size="md">
          <div className="flex flex-col gap-4 rounded-lg bg-white p-5 shadow-[0_0_0_1px_var(--border)]">
            <FormGrid>
              <Field label="Business name">
                <Input value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} />
              </Field>
              <Field label="Statement descriptor" optional hint="Shown on receipts and in wallet payment messages.">
                <Input maxLength={22} value={form.statementDescriptor} onChange={event => setForm({ ...form, statementDescriptor: event.target.value.toUpperCase() })} placeholder="NIMBUS STUDIO" />
              </Field>
              <Field label="Default currency" hint="Pre-selected for new prices, invoices and reports.">
                <SimpleSelect value={form.defaultCurrency} onChange={defaultCurrency => setForm({ ...form, defaultCurrency })} options={CURRENCIES.map(code => ({ value: code, label: code }))} />
              </Field>
              <Field label="Timezone" hint="Used for reports and daily totals.">
                <SimpleSelect value={form.timezone} onChange={timezone => setForm({ ...form, timezone })} options={TIMEZONES.map(zone => ({ value: zone, label: zone.replace(/_/g, ' ') }))} />
              </Field>
            </FormGrid>
            <div className="flex justify-end">
              <Button disabled={!dirty || !form.name.trim() || save.isPending} onClick={() => save.mutate(form)}>
                {save.isPending && <Loader2 className="animate-spin" />}
                Save
              </Button>
            </div>
          </div>
        </Section>
        {canDelete && (
          <Section title="Danger zone" size="md">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg p-5 shadow-[0_0_0_1px_var(--destructive)]">
              <div>
                <div className="text-body font-semibold text-ink">Archive this store</div>
                <div className="text-caption text-secondary-text">Checkouts stop accepting payments. Data is kept for accounting and can be restored by a server admin.</div>
              </div>
              <Button variant="destructive" onClick={async () => (await confirm({ title: `Archive ${store?.name}?`, description: 'All payment links, checkouts and API keys stop working immediately.', confirmLabel: 'Archive store', destructive: true })) && archive.mutate()}>
                Archive store
              </Button>
            </div>
          </Section>
        )}
      </div>
    </>
  )
}
