'use client'

import { Loader2, Plus, Webhook } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { WebhookForm, type WebhookDraft } from '@/components/features/developers/WebhookForm'
import { SecretBox } from '@/components/shared/CodeBlock'
import { EmptyState, formatRelative, StatusBadge } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/trpc'

const empty = (): WebhookDraft => ({ url: '', description: '', events: ['invoice.paid', 'invoice.underpaid', 'invoice.expired', 'checkout.session.completed'] })

export default function WebhooksPage() {
  const router = useRouter()
  const utils = api.useUtils()
  const webhooks = api.developers.webhooks.useQuery()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(empty())
  const [created, setCreated] = useState<{ id: string; secret: string } | null>(null)
  const create = api.developers.createWebhook.useMutation({ onSuccess: async result => (await utils.developers.invalidate(), setCreated({ id: result.endpoint.id, secret: result.secret })) })
  const close = () => (setOpen(false), setTimeout(() => (setCreated(null), setDraft(empty()), create.reset()), 200))

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[640px] text-body text-secondary-text">
          Signed with <code className="font-ui-mono text-caption">ZPay-Signature</code> (HMAC-SHA256, Stripe format). Failed deliveries are retried with exponential backoff for 3 days, from a persistent outbox.
        </p>
        <Button onClick={() => setOpen(true)}>
          <Plus /> Add endpoint
        </Button>
      </div>
      {webhooks.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : !webhooks.data?.length ? (
        <EmptyState icon={<Webhook />} title="No webhook endpoint" description="Get notified when invoices are paid, subscriptions renew or refunds are claimed." action={<Button onClick={() => setOpen(true)}><Plus /> Add endpoint</Button>} />
      ) : (
        <Table className="min-w-[720px]">
          <TableHeader>
            <TableRow>
              <TableHead>Endpoint</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Events</TableHead>
              <TableHead className="text-right">Last 7 days</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {webhooks.data.map(endpoint => {
              const ok = endpoint.stats.succeeded ?? 0
              const failed = (endpoint.stats.failed ?? 0) + (endpoint.stats.pending ?? 0)
              return (
                <TableRow key={endpoint.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/developers/webhooks/${endpoint.id}`)}>
                  <TableCell>
                    <span className="block max-w-[420px] truncate font-ui-mono text-body text-ink">{endpoint.url}</span>
                    {endpoint.description && <span className="block text-caption text-subdued">{endpoint.description}</span>}
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5">
                      <StatusBadge kind="webhook" status={endpoint.status} />
                      {endpoint.failing_since && <Badge variant="warning">Failing {formatRelative(endpoint.failing_since)}</Badge>}
                    </span>
                  </TableCell>
                  <TableCell className="text-copy">{endpoint.enabled_events.includes('*') ? 'All events' : `${endpoint.enabled_events.length} events`}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <span className="text-status-success-fg">{ok} ok</span>
                    {failed > 0 && <span className="text-destructive"> · {failed} failed</span>}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}

      <Dialog open={open} onOpenChange={value => !value && close()}>
        <DialogContent className="sm:max-w-[600px]">
          {created ? (
            <>
              <DialogHeader>
                <DialogTitle>Endpoint created</DialogTitle>
                <DialogDescription>Use this signing secret to verify that events come from ZPay. You can reveal or rotate it later.</DialogDescription>
              </DialogHeader>
              <SecretBox label="Signing secret" value={created.secret} />
              <DialogFooter>
                <Button variant="outline" onClick={close}>
                  Close
                </Button>
                <Button onClick={() => (close(), router.push(`/dashboard/developers/webhooks/${created.id}`))}>Open endpoint</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Add webhook endpoint</DialogTitle>
                <DialogDescription>ZPay sends a POST with a JSON event to this URL.</DialogDescription>
              </DialogHeader>
              <div className="-mx-1 max-h-[65vh] overflow-y-auto px-1 py-1">
                <WebhookForm value={draft} onChange={setDraft} />
              </div>
              {create.error && <p className="text-body text-destructive">{create.error.message}</p>}
              <DialogFooter>
                <Button variant="outline" onClick={close}>
                  Cancel
                </Button>
                <Button disabled={!draft.url || !draft.events.length || create.isPending} onClick={() => create.mutate({ url: draft.url, enabledEvents: draft.events, description: draft.description || undefined })}>
                  {create.isPending && <Loader2 className="animate-spin" />}
                  Add endpoint
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
