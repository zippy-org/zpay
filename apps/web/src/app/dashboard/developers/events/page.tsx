'use client'

import { Radio, Search } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { CodeBlock } from '@/components/shared/CodeBlock'
import { CursorPager } from '@/components/shared/CursorPager'
import { SimpleSelect } from '@/components/shared/form'
import { CopyableId, EmptyState, formatDateTime, fromUnix, Property, PropertyList, StatusBadge } from '@/components/shared/page'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCursorPages, useDebounced } from '@/lib/hooks'
import { eventLabel } from '@/lib/events'
import { api } from '@/lib/trpc'

const EventSheet = ({ id, onClose }: { id: string | null; onClose: () => void }) => {
  const event = api.developers.event.useQuery({ id: id ?? '' }, { enabled: Boolean(id) })
  const data = event.data
  return (
    <Sheet open={Boolean(id)} onOpenChange={open => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-[560px]">
        <SheetHeader>
          <SheetTitle>{data ? eventLabel(data.event.type) : 'Event'}</SheetTitle>
          <SheetDescription className="font-ui-mono">{data?.event.type}</SheetDescription>
        </SheetHeader>
        {!data ? (
          <Skeleton className="mt-6 h-60 w-full" />
        ) : (
          <div className="mt-5 flex flex-col gap-5">
            <PropertyList>
              <Property label="Event ID">
                <CopyableId value={data.event.id} />
              </Property>
              <Property label="Date">{formatDateTime(fromUnix(data.event.created))}</Property>
            </PropertyList>
            <div>
              <div className="mb-1.5 text-caption font-semibold text-ink">Webhook deliveries</div>
              {data.deliveries.length ? (
                <div className="flex flex-col divide-y divide-border rounded-md shadow-[0_0_0_1px_var(--border)]">
                  {data.deliveries.map(delivery => (
                    <a key={delivery.id} href={`/dashboard/developers/webhooks/${delivery.endpoint}`} className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover">
                      <span className="min-w-0 truncate font-ui-mono text-caption text-ink">{delivery.endpoint_url}</span>
                      <StatusBadge kind="webhook" status={delivery.status} />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-body text-subdued">No endpoint listens to this event.</p>
              )}
            </div>
            <div>
              <div className="mb-1.5 text-caption font-semibold text-ink">Event data</div>
              <CodeBlock tabs={[{ label: 'JSON', code: JSON.stringify(data.event, null, 2) }]} maxHeight={420} />
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

const EventsContent = () => {
  const params = useSearchParams()
  const router = useRouter()
  const types = api.developers.eventTypes.useQuery()
  const [type, setType] = useState('all')
  const [objectId, setObjectId] = useState(params.get('object') ?? '')
  const debounced = useDebounced(objectId.trim())
  const pages = useCursorPages(`${type}:${debounced}`)
  const events = api.developers.events.useQuery({ type: type === 'all' ? undefined : type, objectId: debounced || undefined, cursor: pages.cursor }, { placeholderData: previous => previous })
  const selected = params.get('id')
  const open = (id: string | null) => router.replace(id ? `/dashboard/developers/events?id=${id}` : '/dashboard/developers/events', { scroll: false })

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SimpleSelect value={type} onChange={setType} options={[{ value: 'all', label: 'All event types' }, ...(types.data ?? []).map(entry => ({ value: entry.type, label: entry.type }))]} className="w-[260px]" />
        <div className="flex h-8 w-full max-w-[320px] items-center gap-2 rounded-md bg-white px-2.5 shadow-[0_0_0_1px_var(--input)]">
          <Search className="h-3.5 w-3.5 text-subdued" />
          <input value={objectId} onChange={event => setObjectId(event.target.value)} placeholder="Object ID (inv_…, sub_…)" className="h-full w-full bg-transparent font-ui-mono text-body outline-none placeholder:font-ui placeholder:text-disabled" />
        </div>
      </div>
      {events.isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : !events.data?.data.length ? (
        <EmptyState icon={<Radio />} title="No events" description="Every state change (payment detected, invoice paid, subscription renewed…) is recorded here and sent to your webhooks." />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Event</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Object</TableHead>
                <TableHead className="text-right">Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {events.data.data.map(event => {
                const object = event.data.object as { id?: string }
                return (
                  <TableRow key={event.id} className="cursor-pointer" onClick={() => open(event.id)}>
                    <TableCell className="text-ink">{eventLabel(event.type)}</TableCell>
                    <TableCell className="font-ui-mono text-caption text-secondary-text">{event.type}</TableCell>
                    <TableCell className="font-ui-mono text-caption text-secondary-text">{object?.id ?? '—'}</TableCell>
                    <TableCell className="text-right text-secondary-text">{formatDateTime(fromUnix(event.created))}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <CursorPager page={pages.page} hasMore={events.data.hasMore} onPrevious={pages.previous} onNext={() => pages.next(events.data?.nextCursor)} count={events.data.data.length} />
        </>
      )}
      <EventSheet id={selected} onClose={() => open(null)} />
    </>
  )
}

export default function EventsPage() {
  return (
    <Suspense>
      <EventsContent />
    </Suspense>
  )
}
