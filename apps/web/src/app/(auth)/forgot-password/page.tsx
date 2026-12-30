'use client'

import { Loader2, MailCheck } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { AuthCard, AuthField, AuthShell, authInputClassName, authLinkClassName } from '@/components/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const request = api.auth.requestPasswordReset.useMutation()
  return (
    <AuthShell>
      {request.isSuccess ? (
        <AuthCard title="Check your inbox" description={`If an account exists for ${email}, we sent a link to reset the password. It is valid for one hour.`}>
          <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-md bg-status-success-bg text-status-success-fg">
            <MailCheck className="h-5 w-5" />
          </div>
          <Link href="/login" className={authLinkClassName}>
            Back to sign in
          </Link>
        </AuthCard>
      ) : (
        <AuthCard title="Reset your password" description="Enter the email of your account and we will send you a reset link." footer={<Link href="/login" className={authLinkClassName}>Return to sign in</Link>}>
          <form
            onSubmit={event => {
              event.preventDefault()
              request.mutate({ email })
            }}
            className="space-y-5"
          >
            <AuthField label="Email" htmlFor="email">
              <Input id="email" type="email" autoFocus value={email} onChange={event => setEmail(event.target.value)} className={authInputClassName} />
            </AuthField>
            <Button type="submit" size="lg" className="h-10 w-full" disabled={!email || request.isPending}>
              {request.isPending && <Loader2 className="animate-spin" />}Send reset link
            </Button>
          </form>
        </AuthCard>
      )}
    </AuthShell>
  )
}
