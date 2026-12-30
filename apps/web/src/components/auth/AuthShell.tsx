'use client'

import { AlertCircle, Eye, EyeOff, Loader2, Lock } from 'lucide-react'
import Link from 'next/link'
import { forwardRef, useState, type ReactNode } from 'react'
import { Wordmark } from '@/components/layout/BrandMark'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/** Stripe-style skewed band behind the auth card (pure CSS, decorative). */
const STRIPES: { area: string; className: string }[] = [
  { area: '1 / 1 / 10 / -1', className: 'bg-surface-subdued' },
  { area: '7 / 1 / 8 / 3', className: 'bg-[#ddcef9]' },
  { area: '8 / 2 / 9 / 5', className: 'bg-[#ae76fc]' },
  { area: '9 / 1 / 10 / 3', className: 'bg-primary' },
  { area: '10 / 3 / 11 / 6', className: 'bg-[#efe6fe]' },
  { area: '7 / 15 / 8 / 18', className: 'bg-[#efe6fe]' },
]

const AuthBackdrop = () => (
  <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
    <div className="absolute inset-x-0 top-0 grid origin-top-left -skew-y-12" style={{ gridTemplateColumns: 'repeat(17, minmax(0, 1fr))', gridTemplateRows: 'repeat(11, 44px)' }}>
      {STRIPES.map(stripe => (
        <span key={stripe.area} className={stripe.className} style={{ gridArea: stripe.area }} />
      ))}
    </div>
  </div>
)

export const AuthShell = ({ children, showTrustLine = true, wide = false }: { children: ReactNode; showTrustLine?: boolean; wide?: boolean }) => (
  <div className="zp-app relative isolate flex min-h-screen w-full flex-col overflow-hidden bg-white">
    <AuthBackdrop />
    <div className={cn('mx-auto flex w-full flex-1 flex-col px-4 sm:px-0', wide ? 'max-w-[640px]' : 'max-w-[540px]')}>
      <header className="flex h-20 shrink-0 items-center sm:h-[120px]">
        <Link href="/" className="inline-flex items-center rounded-md focus-visible:shadow-[0_0_0_4px_rgba(0,121,208,0.25)]">
          <Wordmark />
        </Link>
      </header>
      <main className="flex-1">
        {children}
        {showTrustLine && (
          <div className="mx-auto mt-6 flex w-fit max-w-full items-start gap-2 px-2 text-caption text-subdued">
            <Lock className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Self-hosted & non-custodial: your keys never leave your wallets. Two-step authentication available.</span>
          </div>
        )}
      </main>
      <footer className="flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 py-8 text-caption text-subdued">
        <span>© {new Date().getFullYear()} ZPay</span>
        <a href="/docs" className="hover:text-ink">
          API docs
        </a>
      </footer>
    </div>
  </div>
)

export const AuthCard = ({ title, description, children, footer, className }: { title?: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string }) => (
  <div className={cn('overflow-hidden rounded-lg bg-white shadow-xl', className)}>
    <div className="px-6 py-8 sm:px-12 sm:py-11">
      {(title || description) && (
        <div className="mb-7">
          {title && <h1 className="text-[24px] font-bold leading-8 tracking-[-0.01em] text-ink">{title}</h1>}
          {description && <p className="mt-2 text-body text-copy">{description}</p>}
        </div>
      )}
      {children}
    </div>
    {footer && <div className="border-t border-border bg-surface-subdued px-6 py-5 text-center text-body text-copy sm:px-12">{footer}</div>}
  </div>
)

export const AuthCardLoading = () => (
  <div className="flex h-[360px] items-center justify-center rounded-lg bg-white shadow-xl">
    <Loader2 className="h-5 w-5 animate-spin text-subdued" strokeWidth={1.75} />
    <span className="sr-only">Loading</span>
  </div>
)

export const authLinkClassName = 'font-semibold text-primary transition-colors hover:text-primary-hover'

export const AuthFormError = ({ children }: { children: ReactNode }) => (
  <div role="alert" className="mb-5 flex items-start gap-2 rounded-md border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-body text-status-danger-fg">
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
    <span>{children}</span>
  </div>
)

export const AuthField = ({ label, htmlFor, error, aside, hint, children }: { label: string; htmlFor: string; error?: string; aside?: ReactNode; hint?: ReactNode; children: ReactNode }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={htmlFor} className="font-semibold">
        {label}
      </Label>
      {aside}
    </div>
    {children}
    {hint && !error && <div className="text-caption text-subdued">{hint}</div>}
    {error && (
      <p id={`${htmlFor}-error`} className="text-caption text-destructive">
        {error}
      </p>
    )}
  </div>
)

export const authInputClassName = 'h-9 px-3'

export const PasswordInput = forwardRef<HTMLInputElement, Omit<React.ComponentProps<'input'>, 'type'> & { invalid?: boolean }>(({ className, invalid, ...props }, ref) => {
  const [isShown, setIsShown] = useState(false)
  return (
    <div className="relative">
      <Input ref={ref} type={isShown ? 'text' : 'password'} aria-invalid={invalid || undefined} className={cn(authInputClassName, 'pr-10', className)} {...props} />
      <button
        type="button"
        onClick={() => setIsShown(shown => !shown)}
        onMouseDown={event => event.preventDefault()}
        aria-label={isShown ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-md text-subdued transition-colors hover:text-ink"
      >
        {isShown ? <EyeOff className="h-4 w-4" strokeWidth={1.75} /> : <Eye className="h-4 w-4" strokeWidth={1.75} />}
      </button>
    </div>
  )
})
PasswordInput.displayName = 'PasswordInput'
