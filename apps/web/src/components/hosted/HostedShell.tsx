/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { PoweredBy } from '@/components/shared/PoweredBy'

type HostedStore = { name: string; logoUrl?: string | null; iconUrl?: string | null; brandColor?: string | null; supportEmail?: string | null; websiteUrl?: string | null }

/** Customer-facing page frame (refund claim, billing portal): the merchant's brand, ZPay stays discreet. */
export const HostedShell = ({ store, livemode = true, children, wide = false }: { store: HostedStore | null | undefined; livemode?: boolean; children: ReactNode; wide?: boolean }) => {
  const brand = store?.brandColor || '#8544FA'
  return (
    <div className="zp-app flex min-h-screen flex-col bg-surface-subdued" style={{ ['--brand' as string]: brand }}>
      <div className="h-1 w-full" style={{ background: brand }} />
      {!livemode && <div className="bg-status-warning-bg py-1.5 text-center text-caption font-semibold text-status-warning-fg">Test mode · no real crypto is moved</div>}
      <div className={cn('mx-auto flex w-full flex-1 flex-col px-4 py-8 sm:py-12', wide ? 'max-w-[880px]' : 'max-w-[520px]')}>
        <header className="mb-6 flex items-center gap-3">
          {!store ? (
            <span className="h-8 w-40 animate-pulse rounded-md bg-border" />
          ) : store.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={store.logoUrl} alt={store.name} className="h-8 max-w-[180px] object-contain" />
          ) : (
            <>
              <span className="flex h-8 w-8 items-center justify-center rounded-full text-body font-bold text-white" style={{ background: brand }}>
                {store.name[0]?.toUpperCase()}
              </span>
              <span className="text-body-lg font-semibold text-ink">{store.name}</span>
            </>
          )}
        </header>
        <main className="flex-1">{children}</main>
        <footer className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-caption text-subdued">
          {store?.supportEmail && (
            <a href={`mailto:${store.supportEmail}`} className="hover:text-ink">
              Contact {store.name}
            </a>
          )}
          <span>
            <PoweredBy label="Powered by" nameClassName="text-copy" />
          </span>
        </footer>
      </div>
    </div>
  )
}

export const HostedCard = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn('rounded-xl bg-white p-6 shadow-[0_0_0_1px_rgba(64,68,82,0.08),0_2px_8px_rgba(0,0,0,0.04)] sm:p-8', className)}>{children}</div>
