'use client'

import { Loader2, Users } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { AuthCard, AuthCardLoading, AuthFormError, AuthShell, authLinkClassName } from '@/components/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/trpc'

export default function InvitePage() {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const me = api.auth.me.useQuery()
  const invitation = api.auth.invitation.useQuery({ token }, { retry: false })
  const accept = api.auth.acceptInvitation.useMutation({
    onSuccess: () => {
      router.replace('/dashboard')
      router.refresh()
    },
  })
  if (me.isLoading || invitation.isLoading) return <AuthShell><AuthCardLoading /></AuthShell>
  if (invitation.error) {
    return (
      <AuthShell>
        <AuthCard title="Invitation unavailable">
          <AuthFormError>{invitation.error.message}</AuthFormError>
          <Link href="/login" className={authLinkClassName}>Go to sign in</Link>
        </AuthCard>
      </AuthShell>
    )
  }
  const data = invitation.data!
  return (
    <AuthShell>
      <AuthCard title={`Join ${data.storeName}`} description={`You were invited as ${data.role} (${data.email}).`}>
        <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-md bg-status-info-bg text-status-info-fg">
          <Users className="h-5 w-5" />
        </div>
        {me.data?.user ? (
          me.data.user.email === data.email ? (
            <Button size="lg" className="h-10 w-full" onClick={() => accept.mutate({ token })} disabled={accept.isPending}>
              {accept.isPending && <Loader2 className="animate-spin" />}Accept invitation
            </Button>
          ) : (
            <AuthFormError>You are signed in as {me.data.user.email}. Sign out and sign in with {data.email}.</AuthFormError>
          )
        ) : (
          <div className="flex flex-col gap-3">
            <Button asChild size="lg" className="h-10 w-full">
              <Link href={`/register?invite=${token}`}>Create my account</Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-10 w-full">
              <Link href={`/login?next=/invite/${token}`}>I already have an account</Link>
            </Button>
          </div>
        )}
      </AuthCard>
    </AuthShell>
  )
}
