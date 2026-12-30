'use client'

import { History } from 'lucide-react'
import { useState } from 'react'
import { EmptyState, formatDateTime, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/trpc'

const humanize = (action: string) => {
  const [object, verb] = action.split('.')
  return `${(object ?? '').replace(/_/g, ' ')} ${(verb ?? '').replace(/_/g, ' ')}`.trim().replace(/^./, letter => letter.toUpperCase())
}

export default function AuditLogPage() {
  const [cursor, setCursor] = useState<string | undefined>(undefined)
  const logs = api.stores.auditLogs.useQuery({ cursor })
  const team = api.stores.members.useQuery()
  const who = (userId: string | null, apiKeyId: string | null) => (userId ? (team.data?.members.find(member => member.user.id === userId)?.user.email ?? 'Former member') : apiKeyId ? `API key ${apiKeyId.slice(0, 12)}…` : 'System')
  return (
    <>
      <PageHeader breadcrumb={{ label: 'Settings', href: '/dashboard/settings' }} title="Audit log" description="Security-relevant actions on this store: wallets, keys, payouts, settings, team." />
      {logs.isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : !logs.data?.length ? (
        <EmptyState icon={<History />} title="Nothing recorded yet" />
      ) : (
        <>
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>By</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>IP</TableHead>
                <TableHead className="text-right">Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.data.map(entry => (
                <TableRow key={entry.id}>
                  <TableCell>
                    <span className="block text-ink">{humanize(entry.action)}</span>
                    <span className="block font-ui-mono text-caption text-subdued">{entry.action}</span>
                  </TableCell>
                  <TableCell className="text-copy">{who(entry.userId, entry.apiKeyId)}</TableCell>
                  <TableCell className="font-ui-mono text-caption text-secondary-text">{entry.targetId || '—'}</TableCell>
                  <TableCell className="font-ui-mono text-caption text-secondary-text">{entry.ip || '—'}</TableCell>
                  <TableCell className="text-right text-secondary-text">{formatDateTime(entry.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {logs.data.length === 50 && (
            <Button variant="outline" className="mt-3" onClick={() => setCursor(logs.data!.at(-1)!.id)}>
              Older entries
            </Button>
          )}
        </>
      )}
    </>
  )
}
