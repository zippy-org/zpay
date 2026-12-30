'use client'

import { ScrollText } from 'lucide-react'
import { useState } from 'react'
import { FilterChips, EmptyState, formatDateTime } from '@/components/shared/page'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useDebounced } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { api } from '@/lib/trpc'

const statusTone = (status: number) => (status >= 500 ? 'bg-status-danger-bg text-status-danger-fg' : status >= 400 ? 'bg-status-warning-bg text-status-warning-fg' : 'bg-status-success-bg text-status-success-fg')

export default function LogsPage() {
  const [status, setStatus] = useState<'all' | 'success' | 'error'>('all')
  const [path, setPath] = useState('')
  const debounced = useDebounced(path.trim())
  const logs = api.developers.logs.useQuery({ status: status === 'all' ? undefined : status, path: debounced || undefined }, { refetchInterval: 10_000, placeholderData: previous => previous })
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <FilterChips value={status} onChange={setStatus} options={[{ value: 'all', label: 'All' }, { value: 'success', label: 'Succeeded' }, { value: 'error', label: 'Failed' }]} />
        <Input className="h-8 w-[260px] font-ui-mono" value={path} onChange={event => setPath(event.target.value)} placeholder="/v1/invoices" />
      </div>
      {logs.isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : !logs.data?.length ? (
        <EmptyState icon={<ScrollText />} title="No API requests yet" description="Every request made with your API keys appears here for 30 days, with its request id to share with support." />
      ) : (
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">Status</TableHead>
              <TableHead>Request</TableHead>
              <TableHead>Request ID</TableHead>
              <TableHead className="text-right">Duration</TableHead>
              <TableHead className="text-right">Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {logs.data.map(log => (
              <TableRow key={log.id}>
                <TableCell>
                  <span className={cn('inline-flex min-w-[42px] justify-center rounded px-1.5 py-0.5 font-ui-mono text-caption font-semibold', statusTone(log.status))}>{log.status}</span>
                </TableCell>
                <TableCell>
                  <span className="font-ui-mono text-caption text-ink">
                    <span className="font-semibold">{log.method}</span> {log.path}
                  </span>
                  {log.error && <span className="block text-caption text-destructive">{log.error}</span>}
                  {log.idempotencyKey && <span className="block text-caption text-subdued">Idempotency-Key: {log.idempotencyKey}</span>}
                </TableCell>
                <TableCell className="font-ui-mono text-caption text-secondary-text">{log.requestId}</TableCell>
                <TableCell className="text-right tabular-nums text-secondary-text">{log.durationMs} ms</TableCell>
                <TableCell className="text-right text-secondary-text">{formatDateTime(log.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
