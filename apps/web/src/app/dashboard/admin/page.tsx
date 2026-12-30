'use client'

import { Activity, CheckCircle2, Loader2, Mail, Pencil, RefreshCw, Server, ShieldAlert, XCircle } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { Field, SimpleSelect } from '@/components/shared/form'
import { EmptyState, formatDate, formatRelative, InfoBanner, PageHeader, PageTabs, Section } from '@/components/shared/page'
import { KpiStrip } from '@/components/shared/KpiStrip'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { api, type RouterOutputs } from '@/lib/trpc'

type ChainRow = RouterOutputs['admin']['chains'][number]
type Tab = 'overview' | 'users' | 'email' | 'chains'

const OverviewTab = () => {
  const overview = api.admin.overview.useQuery(undefined, { refetchInterval: 15_000 })
  const rates = api.treasury.rates.useQuery()
  const utils = api.useUtils()
  const refresh = api.admin.refreshRates.useMutation({ onSuccess: async () => (await utils.treasury.rates.invalidate(), toast.success('Rates refreshed')) })
  if (!overview.data) return <Skeleton className="h-60 w-full" />
  const { heartbeat } = overview.data
  const age = heartbeat ? (Date.now() - new Date(heartbeat.at).getTime()) / 1000 : null
  const online = age !== null && age < 120
  const unhealthy = overview.data.chainStates.filter(state => state.healthy === false)
  return (
    <>
      <KpiStrip
        items={[
          { label: 'Worker', value: online ? 'Online' : 'Offline', tone: online ? 'default' : 'warning', hint: heartbeat ? `Heartbeat ${formatRelative(heartbeat.at)} · v${heartbeat.version}` : 'Never seen: start the worker container' },
          { label: 'Users', value: overview.data.users, hint: overview.data.registrationOpen ? 'Registration open' : 'Registration closed' },
          { label: 'Stores', value: overview.data.stores },
          { label: 'Invoices', value: overview.data.invoices.toLocaleString() },
        ]}
      />
      {!online && (
        <InfoBanner tone="danger" className="mb-6" icon={<ShieldAlert className="h-4 w-4" />}>
          The worker is not running: payments are not detected, webhooks and emails are not sent. Check <code className="font-ui-mono">docker compose logs worker</code>.
        </InfoBanner>
      )}
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <Section title="Background jobs" size="md">
          <div className="flex flex-col divide-y divide-border rounded-lg bg-white shadow-[0_0_0_1px_var(--border)]">
            {Object.entries(heartbeat?.jobs ?? {}).map(([name, value]) => {
              // worker reports "<ISO date | never> · <result>"
              const [at, ...rest] = String(value).split(' · ')
              const result = rest.join(' · ')
              const failed = /error|fail/i.test(result)
              return (
                <div key={name} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="flex min-w-0 items-center gap-2 font-ui-mono text-caption text-ink">
                    <Activity className={cn('h-3.5 w-3.5 shrink-0', failed ? 'text-destructive' : 'text-subdued')} />
                    {name}
                  </span>
                  <span className={cn('min-w-0 truncate text-right text-caption', failed ? 'text-destructive' : 'text-secondary-text')} title={result}>
                    {at === 'never' ? 'not run yet' : formatRelative(at)}
                    {result && result !== 'ok' ? ` · ${result}` : ''}
                  </span>
                </div>
              )
            })}
            {!heartbeat && <p className="p-4 text-body text-subdued">No job has run yet.</p>}
          </div>
          {unhealthy.length > 0 && <p className="mt-3 text-caption text-status-warning-fg">{unhealthy.length} chain scanner(s) reporting errors: see the Chains tab.</p>}
        </Section>
        <Section title="Exchange rates" size="md" actions={<Button variant="outline" size="sm" disabled={refresh.isPending} onClick={() => refresh.mutate()}>{refresh.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />} Refresh now</Button>}>
          <div className="max-h-[360px] overflow-y-auto rounded-lg bg-white shadow-[0_0_0_1px_var(--border)]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pair</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead>Sources</TableHead>
                  <TableHead className="text-right">Updated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(rates.data ?? []).map(rate => (
                  <TableRow key={rate.id}>
                    <TableCell className="font-ui-mono text-caption text-ink">{rate.id}</TableCell>
                    <TableCell className="text-right font-ui-mono text-caption tabular-nums">{Number(rate.rate).toPrecision(8)}</TableCell>
                    <TableCell className="text-caption text-secondary-text">{Object.keys((rate.sources ?? {}) as Record<string, number>).join(', ') || 'manual'}</TableCell>
                    <TableCell className="text-right text-caption text-secondary-text">{formatRelative(rate.updatedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Section>
      </div>
    </>
  )
}

const UsersTab = () => {
  const { me } = useDashboard()
  const confirm = useConfirm()
  const utils = api.useUtils()
  const users = api.admin.users.useQuery()
  const overview = api.admin.overview.useQuery()
  const flags = api.admin.setUserFlags.useMutation({ onSuccess: async () => (await utils.admin.invalidate(), toast.success('User updated')) })
  const registration = api.admin.setRegistration.useMutation({ onSuccess: async () => (await utils.admin.invalidate(), toast.success('Registration updated')) })
  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4 rounded-lg bg-white p-4 shadow-[0_0_0_1px_var(--border)]">
        <div>
          <div className="text-body font-semibold text-ink">Public registration</div>
          <div className="text-caption text-secondary-text">When closed, new people can only join through a store invitation.</div>
        </div>
        <Switch checked={overview.data?.registrationOpen ?? false} onCheckedChange={open => registration.mutate({ open })} />
      </div>
      {!users.data ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Stores</TableHead>
              <TableHead>2FA</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead>Server admin</TableHead>
              <TableHead>Access</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.data.map(user => {
              const self = user.id === me?.user?.id
              return (
                <TableRow key={user.id}>
                  <TableCell>
                    <span className="block font-semibold text-ink">
                      {user.name || user.email} {self && <Badge variant="neutral">You</Badge>}
                    </span>
                    {user.name && <span className="block text-caption text-subdued">{user.email}</span>}
                  </TableCell>
                  <TableCell className="max-w-[280px] whitespace-normal text-caption text-copy">{user.memberships.map(membership => `${membership.store.name} (${membership.role})`).join(', ') || '—'}</TableCell>
                  <TableCell>{user.totpEnabled ? <Badge variant="success">On</Badge> : <Badge variant="neutral">Off</Badge>}</TableCell>
                  <TableCell className="text-secondary-text">{formatDate(user.createdAt)}</TableCell>
                  <TableCell>
                    <Switch checked={user.isServerAdmin} disabled={self} onCheckedChange={isServerAdmin => flags.mutate({ userId: user.id, isServerAdmin })} aria-label="Server admin" />
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={self}
                      onClick={async () => (user.disabledAt || (await confirm({ title: `Disable ${user.email}?`, description: 'They are signed out everywhere and cannot sign in. Their stores keep working.', confirmLabel: 'Disable', destructive: true }))) && flags.mutate({ userId: user.id, disabled: !user.disabledAt })}
                    >
                      {user.disabledAt ? 'Enable' : 'Disable'}
                    </Button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </>
  )
}

const EmailTab = () => {
  const utils = api.useUtils()
  const smtp = api.admin.smtp.useQuery()
  const [form, setForm] = useState({ url: '', from: '' })
  const [to, setTo] = useState('')
  useEffect(() => {
    if (smtp.data) setForm(current => ({ ...current, from: smtp.data.from }))
  }, [smtp.data])
  const save = api.admin.setSmtp.useMutation({ onSuccess: async () => (await utils.admin.smtp.invalidate(), setForm(current => ({ ...current, url: '' })), toast.success('SMTP saved')) })
  const test = api.admin.testSmtp.useMutation({ onSuccess: () => toast.success('Test email sent'), onError: error => toast.error('Sending failed', { description: error.message }) })
  if (!smtp.data) return <Skeleton className="h-40 w-full" />
  return (
    <div className="flex max-w-[640px] flex-col gap-6">
      <div className={cn('flex items-center gap-3 rounded-lg px-4 py-3 text-body', smtp.data.configured ? 'bg-status-success-bg text-status-success-fg' : 'bg-status-warning-bg text-status-warning-fg')}>
        {smtp.data.configured ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
        {smtp.data.configured ? (smtp.data.fromEnv ? 'Configured through the SMTP_URL environment variable.' : 'Configured from the dashboard.') : 'Not configured: receipts, invitations, password resets and refund links cannot be emailed.'}
      </div>
      {!smtp.data.fromEnv && (
        <div className="flex flex-col gap-4 rounded-lg bg-white p-5 shadow-[0_0_0_1px_var(--border)]">
          <Field label="SMTP URL" hint="smtps://user:password@smtp.example.com:465 — stored encrypted, never displayed again.">
            <Input className="font-ui-mono" type="password" autoComplete="off" value={form.url} onChange={event => setForm({ ...form, url: event.target.value.trim() })} placeholder={smtp.data.configured ? '•••••••• (leave empty to keep)' : 'smtps://…'} />
          </Field>
          <Field label="From address">
            <Input value={form.from} onChange={event => setForm({ ...form, from: event.target.value })} placeholder="ZPay <payments@example.com>" />
          </Field>
          <div className="flex justify-end">
            <Button disabled={(!form.url && !smtp.data.configured) || !form.from || save.isPending} onClick={() => save.mutate({ url: form.url, from: form.from })}>
              Save
            </Button>
          </div>
        </div>
      )}
      <div className="flex items-end gap-2">
        <Field label="Send a test email to" className="flex-1">
          <Input type="email" value={to} onChange={event => setTo(event.target.value.trim())} placeholder="you@example.com" />
        </Field>
        <Button variant="outline" disabled={!smtp.data.configured || !to || test.isPending} onClick={() => test.mutate({ to })}>
          {test.isPending ? <Loader2 className="animate-spin" /> : <Mail />} Send test
        </Button>
      </div>
    </div>
  )
}

const EndpointDialog = ({ row, onOpenChange }: { row: ChainRow | null; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const [url, setUrl] = useState('')
  const [backend, setBackend] = useState<'esplora' | 'blockbook' | 'bitcoind'>('esplora')
  const [apiKey, setApiKey] = useState('')
  useEffect(() => {
    if (row) (setUrl(row.overridden ? (row.endpoint ?? '') : ''), setBackend((row.backend as typeof backend) ?? 'esplora'), setApiKey(''))
  }, [row])
  const save = api.admin.setEndpoint.useMutation({ onSuccess: async () => (await utils.admin.chains.invalidate(), toast.success('Endpoint saved'), onOpenChange(false)) })
  if (!row) return null
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{row.name}</DialogTitle>
          <DialogDescription>Use your own node or provider for privacy and reliability. Leave empty to use the public default.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Endpoint URL" hint={row.overridden ? undefined : `Default: ${row.endpoint ?? 'none'}`}>
            <Input className="font-ui-mono" value={url} onChange={event => setUrl(event.target.value.trim())} placeholder={row.family === 'utxo' ? 'https://mempool.space/api' : 'https://rpc.example.com'} />
          </Field>
          {row.family === 'utxo' && (
            <Field label="Backend">
              <SimpleSelect value={backend} onChange={value => setBackend(value as typeof backend)} options={[{ value: 'esplora', label: 'Esplora / mempool.space API' }, { value: 'blockbook', label: 'Blockbook' }, { value: 'bitcoind', label: 'Bitcoin Core RPC' }]} />
            </Field>
          )}
          <Field label="API key" optional hint="Sent as a header when the provider needs one.">
            <Input type="password" autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value.trim())} />
          </Field>
        </div>
        <DialogFooter>
          {row.overridden && (
            <Button variant="ghost" className="mr-auto" onClick={() => save.mutate({ chain: row.chain, network: row.network, url: null })}>
              Reset to default
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate({ chain: row.chain, network: row.network, url: url || null, backend: row.family === 'utxo' ? backend : undefined, apiKey: apiKey || undefined })}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const ChainsTab = () => {
  const [probe, setProbe] = useState(false)
  const chains = api.admin.chains.useQuery({ probe }, { placeholderData: previous => previous })
  const [editing, setEditing] = useState<ChainRow | null>(null)
  const [network, setNetwork] = useState<'mainnet' | 'testnet'>('mainnet')
  const rows = (chains.data ?? []).filter(row => row.network === network)
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md bg-surface-subdued p-0.5">
          {(['mainnet', 'testnet'] as const).map(value => (
            <button key={value} type="button" onClick={() => setNetwork(value)} className={cn('h-7 rounded-[5px] px-3 text-body font-semibold capitalize', network === value ? 'bg-white text-ink shadow-xs' : 'text-secondary-text')}>
              {value}
            </button>
          ))}
        </div>
        <Button variant="outline" disabled={chains.isFetching} onClick={() => (probe ? chains.refetch() : setProbe(true))}>
          {chains.isFetching && probe ? <Loader2 className="animate-spin" /> : <Server />} Check all endpoints
        </Button>
      </div>
      {!chains.data ? (
        <Skeleton className="h-60 w-full" />
      ) : !rows.length ? (
        <EmptyState title="No chain" />
      ) : (
        <Table className="min-w-[820px]">
          <TableHeader>
            <TableRow>
              <TableHead>Chain</TableHead>
              <TableHead>Endpoint</TableHead>
              <TableHead>Scanner</TableHead>
              <TableHead>Probe</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(row => (
              <TableRow key={`${row.chain}:${row.network}`}>
                <TableCell>
                  <span className="block font-semibold text-ink">{row.name}</span>
                  <span className="block font-ui-mono text-caption text-subdued">{row.chain}</span>
                </TableCell>
                <TableCell className="max-w-[300px]">
                  {row.nodeBased ? (
                    <span className="text-caption text-secondary-text">Per wallet (your own node)</span>
                  ) : (
                    <>
                      <span className="block truncate font-ui-mono text-caption text-copy">{row.endpoint ?? '—'}</span>
                      {row.overridden ? <Badge variant="info">Custom</Badge> : <span className="text-caption text-subdued">Public default</span>}
                    </>
                  )}
                </TableCell>
                <TableCell className="text-caption">
                  {row.healthy === null ? (
                    <span className="text-subdued">Not used yet</span>
                  ) : row.healthy ? (
                    <span className="text-status-success-fg">
                      Block {row.lastBlock} · {formatRelative(row.lastSyncAt)}
                    </span>
                  ) : (
                    <span className="text-destructive" title={row.error}>
                      Error: {row.error.slice(0, 60)}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-caption">
                  {row.health ? (
                    row.health.ok ? (
                      <span className="text-status-success-fg">
                        OK · {row.health.latencyMs} ms
                      </span>
                    ) : (
                      <span className="text-destructive">{'error' in row.health ? String(row.health.error).slice(0, 50) : 'Failed'}</span>
                    )
                  ) : (
                    <span className="text-subdued">—</span>
                  )}
                </TableCell>
                <TableCell>
                  {!row.nodeBased && (
                    <Button variant="ghost" size="icon-sm" aria-label="Edit endpoint" onClick={() => setEditing(row)}>
                      <Pencil />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <EndpointDialog row={editing} onOpenChange={open => !open && setEditing(null)} />
    </>
  )
}

const AdminContent = () => {
  const { me } = useDashboard()
  const params = useSearchParams()
  const router = useRouter()
  const tab = (['overview', 'users', 'email', 'chains'].includes(params.get('tab') ?? '') ? params.get('tab') : 'overview') as Tab
  if (me && !me.user?.isServerAdmin) return <EmptyState icon={<ShieldAlert />} title="Server admins only" description="Ask the person who installed ZPay to grant you access." />
  return (
    <>
      <PageHeader title="Server admin" description="This ZPay installation: users, email delivery, blockchain endpoints and background jobs." />
      <PageTabs className="mb-6" value={tab} onChange={value => router.replace(`/dashboard/admin?tab=${value}`)} items={[{ label: 'Overview', value: 'overview' }, { label: 'Users', value: 'users' }, { label: 'Email', value: 'email' }, { label: 'Chains & RPC', value: 'chains' }]} />
      {tab === 'overview' && <OverviewTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'email' && <EmailTab />}
      {tab === 'chains' && <ChainsTab />}
    </>
  )
}

export default function AdminPage() {
  return (
    <Suspense>
      <AdminContent />
    </Suspense>
  )
}
