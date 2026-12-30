'use client'

import { BookOpen, FileJson } from 'lucide-react'
import type { ReactNode } from 'react'
import { PageHeader, PageTabs } from '@/components/shared/page'
import { Button } from '@/components/ui/button'

export default function DevelopersLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        title="Developers"
        description="REST API (Stripe-compatible conventions), webhooks, events and request logs."
        actions={
          <>
            <Button variant="outline" asChild>
              <a href="/api/openapi.json" target="_blank" rel="noopener noreferrer">
                <FileJson /> OpenAPI
              </a>
            </Button>
            <Button variant="outline" asChild>
              <a href="/docs" target="_blank" rel="noopener noreferrer">
                <BookOpen /> API reference
              </a>
            </Button>
          </>
        }
      />
      <PageTabs
        className="mb-6"
        items={[
          { label: 'Overview', href: '/dashboard/developers' },
          { label: 'API keys', href: '/dashboard/developers/api-keys' },
          { label: 'Webhooks', href: '/dashboard/developers/webhooks' },
          { label: 'Events', href: '/dashboard/developers/events' },
          { label: 'Logs', href: '/dashboard/developers/logs' },
        ]}
      />
      {children}
    </>
  )
}
