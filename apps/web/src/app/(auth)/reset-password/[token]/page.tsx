'use client'

import { Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { AuthCard, AuthField, AuthFormError, AuthShell, authLinkClassName, PasswordInput } from '@/components/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/trpc'

export default function ResetPasswordPage() {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const reset = api.auth.resetPassword.useMutation({ onError: cause => setError(cause.message) })
  return (
    <AuthShell>
      <AuthCard title="Choose a new password" footer={<Link href="/login" className={authLinkClassName}>Return to sign in</Link>}>
        {error && <AuthFormError>{error}</AuthFormError>}
        <form
          onSubmit={async event => {
            event.preventDefault()
            if (password !== confirm) return setError('Passwords do not match')
            await reset.mutateAsync({ token, password })
            router.replace('/login')
          }}
          className="space-y-5"
        >
          <AuthField label="New password" htmlFor="password" hint="At least 10 characters.">
            <PasswordInput id="password" autoFocus value={password} onChange={event => setPassword(event.target.value)} />
          </AuthField>
          <AuthField label="Confirm password" htmlFor="confirm">
            <PasswordInput id="confirm" value={confirm} onChange={event => setConfirm(event.target.value)} />
          </AuthField>
          <Button type="submit" size="lg" className="h-10 w-full" disabled={reset.isPending || password.length < 10}>
            {reset.isPending && <Loader2 className="animate-spin" />}Update password
          </Button>
        </form>
      </AuthCard>
    </AuthShell>
  )
}
