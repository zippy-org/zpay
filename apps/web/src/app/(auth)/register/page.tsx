'use client'

import { Check, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { AuthCard, AuthCardLoading, AuthField, AuthFormError, AuthShell, authInputClassName, authLinkClassName, PasswordInput } from '@/components/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'

const PERKS = ['0% processing fee, forever', '60+ cryptocurrencies across 21 networks', 'Non-custodial: funds go straight to your wallets', 'Stripe-grade checkout, subscriptions & API']

const RegisterForm = () => {
  const router = useRouter()
  const invitation = useSearchParams().get('invite') ?? undefined
  const me = api.auth.me.useQuery()
  const invite = api.auth.invitation.useQuery({ token: invitation! }, { enabled: Boolean(invitation), retry: false })
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const register = api.auth.register.useMutation({ onError: () => undefined })

  const effectiveEmail = invite.data?.email ?? email

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    try {
      const result = await register.mutateAsync({ name, email: effectiveEmail, password, invitation })
      router.replace(invitation ? '/dashboard' : '/onboarding')
      router.refresh()
      void result
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  if (me.isLoading) return <AuthCardLoading />
  if (!invitation && me.data && !me.data.registrationOpen && !me.data.user) {
    return (
      <AuthCard title="Registration is closed" description="This ZPay server only accepts new accounts by invitation. Ask an administrator to invite you.">
        <Link href="/login" className={authLinkClassName}>
          Back to sign in
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={invite.data ? `Join ${invite.data.storeName}` : 'Create your ZPay account'}
      description={invite.data ? `You were invited as ${invite.data.role}.` : undefined}
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className={authLinkClassName}>
            Sign in
          </Link>
        </>
      }
    >
      {!invite.data && (
        <ul className="mb-6 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {PERKS.map(perk => (
            <li key={perk} className="flex items-start gap-1.5 text-caption text-copy">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-success-fg" strokeWidth={2.5} />
              {perk}
            </li>
          ))}
        </ul>
      )}
      {error && <AuthFormError>{error}</AuthFormError>}
      <form noValidate method="post" onSubmit={submit} className="space-y-5">
        <AuthField label="Full name" htmlFor="name">
          <Input id="name" autoFocus autoComplete="name" value={name} onChange={event => setName(event.target.value)} className={authInputClassName} />
        </AuthField>
        <AuthField label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" value={effectiveEmail} disabled={Boolean(invite.data)} onChange={event => setEmail(event.target.value)} className={authInputClassName} />
        </AuthField>
        <AuthField label="Password" htmlFor="password" hint="At least 10 characters.">
          <PasswordInput id="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} />
        </AuthField>
        <Button type="submit" size="lg" className="h-10 w-full" disabled={register.isPending || !effectiveEmail || password.length < 10}>
          {register.isPending && <Loader2 className="animate-spin" />}
          {invite.data ? 'Accept invitation' : 'Create account'}
        </Button>
      </form>
    </AuthCard>
  )
}

export default function RegisterPage() {
  return (
    <AuthShell>
      <Suspense fallback={<AuthCardLoading />}>
        <RegisterForm />
      </Suspense>
    </AuthShell>
  )
}
