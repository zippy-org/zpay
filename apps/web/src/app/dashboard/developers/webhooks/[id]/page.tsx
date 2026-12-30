'use client'

import { Eye, Loader2, Pencil, RefreshCw, RotateCcw, Send, Trash2 } from 'lucide-react'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { WebhookForm, type WebhookDraft } from '@/components/features/developers/WebhookForm'
import { CodeBlock, SecretBox } from '@/components/shared/CodeBlock'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { CursorPager } from '@/components/shared/CursorPager'
import { CopyableId, DetailLayout, EmptyState, FilterChips, formatDateTime, formatRelative, fromUnix, InfoBanner, Property, PropertyList, Section, StatusBadge } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCursorPages } from '@/lib/hooks'
import { eventLabel } from '@/lib/events'
import { cn } from '@/lib/utils'
import { api } from '@/lib/trpc'

const DeliverySheet = ({ id, onClose }: { id: string | null; onClose: () => void }) => {
  const utils = api.useUtils()
  const delivery = api.developers.delivery.useQuery({ id: id ?? '' }, { enabled: Boolean(id) })
  const redeliver = api.developers.redeliver.useMutation({ onSuccess: async result => (await utils.developers.invalidate(), toast[result.status === 'succeeded' ? 'success' : 'error'](result.status === 'succeeded' ? 'Delivered' : `Failed again${result.response_status ? ` (${result.response_status})` : ''}`)) })
  const data = delivery.data
  return (
    <Sheet open={Boolean(id)} onOpenChange={open => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-[560px]">
        <SheetHeader>
          <SheetTitle>{data ? eventLabel(data.payload.type) : 'Delivery'}</SheetTitle>
          <SheetDescription className="font-ui-mono">{data?.payload.type}</SheetDescription>
        </SheetHeader>
        {!data ? (
          <Skeleton className="mt-6 h-60 w-full" />
        ) : (
          <div className="mt-5 flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <StatusBadge kind="webhook" status={data.status} />
              <Button variant="outline" size="sm" disabled={redeliver.isPending} onClick={() => redeliver.mutate({ deliveryId: data.id })}>
                {redeliver.isPending ? <Loader2 className="animate-spin" /> : <RotateCcw />} Resend
              </Button>
            </div>
            <PropertyList>
              <Property label="Response">{data.response_status ? `HTTP ${data.response_status}` : (data.error ?? '—')}</Property>
              <Property label="Duration">{data.duration_ms !== null ? `${data.duration_ms} ms` : '—'}</Property>
              <Property label="Attempts">{data.attempts}</Property>
              {data.next_attempt_at && <Property label="Next retry">{formatDateTime(fromUnix(data.next_attempt_at))}</Property>}
              <Property label="Event ID">
                <CopyableId value={data.payload.id} />
              </Property>
            </PropertyList>
            <div>
              <div className="mb-1.5 text-caption font-semibold text-ink">Request body</div>
              <CodeBlock tabs={[{ label: 'JSON', code: JSON.stringify(data.payload, null, 2) }]} maxHeight={360} />
            </div>
            {data.response_body && (
              <div>
                <div className="mb-1.5 text-caption font-semibold text-ink">Response body</div>
                <CodeBlock tabs={[{ label: 'Response', code: data.response_body }]} maxHeight={200} />
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

export default function WebhookEndpointPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const confirm = useConfirm()
  const utils = api.useUtils()
  const endpoint = api.developers.webhook.useQuery({ id })
  const [status, setStatus] = useState<'all' | 'succeeded' | 'failed' | 'pending'>('all')
  const pages = useCursorPages(status)
  const deliveries = api.developers.deliveries.useQuery({ endpointId: id, cursor: pages.cursor, status: status === 'all' ? undefined : status }, { placeholderData: previous => previous, refetchInterval: 10_000 })
  const [selected, setSelected] = useState<string | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [editing, setEditing] = useState<WebhookDraft | null>(null)
  const refresh = () => utils.developers.invalidate()
  const update = api.developers.updateWebhook.useMutation({ onSuccess: async () => (await refresh(), toast.success('Endpoint updated'), setEditing(null)) })
  const remove = api.developers.deleteWebhook.useMutation({ onSuccess: async () => (await refresh(), toast.success('Endpoint deleted'), router.push('/dashboard/developers/webhooks')) })
  const reveal = api.developers.revealSecret.useMutation({ onSuccess: result => setSecret(result.secret) })
  const rotate = api.developers.rotateSecret.useMutation({ onSuccess: result => (setSecret(result.secret), toast.success('Secret rotated', { description: 'The previous secret stays valid for 24 hours.' })) })
  const test = api.developers.sendTest.useMutation({ onSuccess: async result => (await refresh(), toast[result.status === 'succeeded' ? 'success' : 'error'](result.status === 'succeeded' ? 'Test event delivered' : `Test event failed${result.response_status ? ` (HTTP ${result.response_status})` : ''}`)) })

  if (endpoint.isLoading) return <Skeleton className="h-60 w-full" />
  if (!endpoint.data) return <EmptyState title="Endpoint not found" />
  const data = endpoint.data

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="break-all font-ui-mono text-heading font-semibold text-ink">{data.url}</div>
          <div className="mt-1 flex items-center gap-2">
            <StatusBadge kind="webhook" status={data.status} />
            {data.description && <span className="text-body text-secondary-text">{data.description}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={test.isPending} onClick={() => test.mutate({ endpointId: id })}>
            {test.isPending ? <Loader2 className="animate-spin" /> : <Send />} Send test event
          </Button>
          <Button variant="outline" onClick={() => setEditing({ url: data.url, description: data.description ?? '', events: data.enabled_events })}>
            <Pencil /> Edit
          </Button>
          <Button variant="outline" onClick={async () => (await confirm({ title: 'Delete this endpoint?', description: 'Pending retries are dropped.', confirmLabel: 'Delete endpoint', destructive: true })) && remove.mutate({ id })}>
            <Trash2 /> Delete
          </Button>
        </div>
      </div>
      {data.status === 'disabled' && data.disabled_reason && (
        <InfoBanner tone="warning" className="mb-6">
          Disabled: {data.disabled_reason}. Fix the endpoint, then enable it again. Missed events can be resent from the list below.
        </InfoBanner>
      )}
      <DetailLayout
        aside={
          <PropertyList>
            <Property label="Endpoint ID">
              <CopyableId value={data.id} />
            </Property>
            <Property label="Enabled">
              <Switch checked={data.status === 'enabled'} onCheckedChange={checked => update.mutate({ id, status: checked ? 'enabled' : 'disabled' })} />
            </Property>
            <Property label="Signing secret">
              {secret ? (
                <SecretBox label="whsec" value={secret} />
              ) : (
                <span className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => reveal.mutate({ id })}>
                    <Eye /> Reveal
                  </Button>
                  <Button variant="outline" size="sm" onClick={async () => (await confirm({ title: 'Rotate the signing secret?', description: 'A new secret is generated; the current one keeps working for 24 hours.', confirmLabel: 'Rotate' })) && rotate.mutate({ id })}>
                    <RefreshCw /> Rotate
                  </Button>
                </span>
              )}
            </Property>
            <Property label="Listening to">
              {data.enabled_events.includes('*') ? 'All events' : (
                <span className="flex flex-col gap-0.5 font-ui-mono text-caption">
                  {data.enabled_events.map(type => (
                    <span key={type}>{type}</span>
                  ))}
                </span>
              )}
            </Property>
            <Property label="Created">{formatDateTime(fromUnix(data.created))}</Property>
          </PropertyList>
        }
      >
        <Section title="Event deliveries" size="md">
          <FilterChips value={status} onChange={setStatus} options={[{ value: 'all', label: 'All' }, { value: 'succeeded', label: 'Succeeded' }, { value: 'failed', label: 'Failed' }, { value: 'pending', label: 'Retrying' }]} className="mb-3" />
          {deliveries.data?.data.length ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Response</TableHead>
                    <TableHead className="text-right">Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deliveries.data.data.map(delivery => (
                    <TableRow key={delivery.id} className={cn('cursor-pointer', selected === delivery.id && 'bg-surface-hover')} onClick={() => setSelected(delivery.id)}>
                      <TableCell className="font-ui-mono text-caption text-ink">{'type' in delivery.event ? delivery.event.type : delivery.event.id}</TableCell>
                      <TableCell>
                        <StatusBadge kind="webhook" status={delivery.status} />
                      </TableCell>
                      <TableCell className="text-copy">
                        {delivery.response_status ?? delivery.error ?? '—'}
                        {delivery.attempts > 1 ? <span className="text-subdued"> · {delivery.attempts} attempts</span> : null}
                      </TableCell>
                      <TableCell className="text-right text-secondary-text">{formatRelative(delivery.created)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <CursorPager page={pages.page} hasMore={deliveries.data.hasMore} onPrevious={pages.previous} onNext={() => pages.next(deliveries.data?.nextCursor)} count={deliveries.data.data.length} />
            </>
          ) : (
            <p className="text-body text-subdued">No delivery yet. Send a test event to try your endpoint.</p>
          )}
        </Section>
      </DetailLayout>

      <DeliverySheet id={selected} onClose={() => setSelected(null)} />
      <Dialog open={Boolean(editing)} onOpenChange={open => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Edit endpoint</DialogTitle>
            <DialogDescription>Changes apply to the next events.</DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="-mx-1 max-h-[65vh] overflow-y-auto px-1 py-1">
              <WebhookForm value={editing} onChange={setEditing} />
            </div>
          )}
          {update.error && <p className="text-body text-destructive">{update.error.message}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button disabled={!editing?.url || !editing.events.length || update.isPending} onClick={() => editing && update.mutate({ id, url: editing.url, description: editing.description, enabledEvents: editing.events })}>
              {update.isPending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
