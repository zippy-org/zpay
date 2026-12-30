'use client'

import { Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { AuthCard, AuthField, AuthFormError, AuthShell, authInputClassName, authLinkClassName, PasswordInput } from '@/components/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'

const LoginForm = () => {
  const router = useRouter()
  const params = useSearchParams()
  const next = params.get('next') ?? '/dashboard'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'credentials' | 'two-factor'>('credentials')
  const [error, setError] = useState<string | null>(null)
  const login = api.auth.login.useMutation({ onError: () => undefined })
  const verify = api.auth.verifyTwoFactor.useMutation({ onError: () => undefined })
  const me = api.auth.me.useQuery()

  const done = () => {
    router.replace(next.startsWith('/') ? next : '/dashboard')
    router.refresh()
  }

  const submitCredentials = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    try {
      const result = await login.mutateAsync({ email, password })
      if (result.twoFactorRequired) setStep('two-factor')
      else done()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const submitCode = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    try {
      await verify.mutateAsync({ code })
      done()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  if (step === 'two-factor') {
    return (
      <AuthCard title="Two-step authentication" description="Enter the 6-digit code from your authenticator app, or one of your recovery codes.">
        {error && <AuthFormError>{error}</AuthFormError>}
        <form onSubmit={submitCode} className="space-y-5">
          <AuthField label="Authentication code" htmlFor="code">
            <Input id="code" autoFocus inputMode="numeric" autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value)} className={`${authInputClassName} tracking-[0.3em]`} placeholder="123 456" />
          </AuthField>
          <Button type="submit" size="lg" className="h-10 w-full" disabled={verify.isPending || code.length < 6}>
            {verify.isPending && <Loader2 className="animate-spin" />}Verify
          </Button>
          <button type="button" className="w-full text-body text-subdued hover:text-ink" onClick={() => setStep('credentials')}>
            Use another account
          </button>
        </form>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title="Sign in to your account"
      footer={
        me.data?.registrationOpen ? (
          <>
            New to ZPay?{' '}
            <Link href="/register" className={authLinkClassName}>
              Create account
            </Link>
          </>
        ) : (
          <>Accounts are created by invitation on this server.</>
        )
      }
    >
      {error && <AuthFormError>{error}</AuthFormError>}
      <form noValidate method="post" onSubmit={submitCredentials} className="space-y-5">
        <AuthField label="Email" htmlFor="email">
          <Input id="email" type="email" autoFocus autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} className={authInputClassName} />
        </AuthField>
        <AuthField
          label="Password"
          htmlFor="password"
          aside={
            <Link href="/forgot-password" className="text-body font-medium text-primary hover:text-primary-hover">
              Forgot your password?
            </Link>
          }
        >
          <PasswordInput id="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} />
        </AuthField>
        <Button type="submit" size="lg" className="h-10 w-full" disabled={login.isPending || !email || !password}>
          {login.isPending && <Loader2 className="animate-spin" />}Sign in
        </Button>
      </form>
    </AuthCard>
  )
}

export default function LoginPage() {
  return (
    <AuthShell>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  )
}
