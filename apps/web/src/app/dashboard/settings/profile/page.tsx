'use client'

import { Laptop, Loader2, LogOut, ShieldCheck, ShieldOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { Field, FormGrid } from '@/components/shared/form'
import { formatRelative, PageHeader, Section } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'

const Card = ({ children }: { children: React.ReactNode }) => <div className="flex flex-col gap-4 rounded-lg bg-white p-5 shadow-[0_0_0_1px_var(--border)]">{children}</div>

const describeAgent = (agent: string) => {
  const browser = /Edg\//.test(agent) ? 'Edge' : /Chrome\//.test(agent) ? 'Chrome' : /Firefox\//.test(agent) ? 'Firefox' : /Safari\//.test(agent) ? 'Safari' : /curl|node|python/i.test(agent) ? 'Script' : 'Browser'
  const os = /Mac OS X/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Linux/.test(agent) ? 'Linux' : ''
  return [browser, os].filter(Boolean).join(' on ')
}

const TwoFactorDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const start = api.auth.startTotp.useMutation()
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState<string[] | null>(null)
  const confirm = api.auth.confirmTotp.useMutation({ onSuccess: async result => (await utils.auth.me.invalidate(), setCodes(result.recoveryCodes)) })
  useEffect(() => {
    if (open && !start.data && !start.isPending) start.mutate()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => (onOpenChange(false), setTimeout(() => (setCodes(null), setCode(''), start.reset(), confirm.reset()), 200))
  return (
    <Dialog open={open} onOpenChange={value => !value && close()}>
      <DialogContent className="sm:max-w-[460px]">
        {codes ? (
          <>
            <DialogHeader>
              <DialogTitle>Save your recovery codes</DialogTitle>
              <DialogDescription>Each code works once if you lose your phone. Store them in your password manager: they are not shown again.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-md bg-surface-subdued p-4 font-ui-mono text-body text-ink">
              {codes.map(entry => (
                <span key={entry}>{entry}</span>
              ))}
            </div>
            <Button variant="outline" className="self-start" onClick={async () => (await navigator.clipboard.writeText(codes.join('\n')), toast.success('Recovery codes copied'))}>
              Copy all codes
            </Button>
            <DialogFooter>
              <Button onClick={close}>I saved them</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Set up two-step authentication</DialogTitle>
              <DialogDescription>Scan the QR code with an authenticator app (1Password, Google Authenticator, Authy…), then enter the 6-digit code.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col items-center gap-3">
              {start.data ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={start.data.qr} alt="Authenticator QR code" className="h-44 w-44 rounded-md bg-white p-2 shadow-[0_0_0_1px_var(--border)]" />
                  <details className="w-full text-caption text-secondary-text">
                    <summary className="cursor-pointer">Can’t scan? Enter the key manually</summary>
                    <code className="mt-1 block break-all font-ui-mono text-ink">{start.data.secret}</code>
                  </details>
                </>
              ) : (
                <Loader2 className="h-6 w-6 animate-spin text-subdued" />
              )}
              <Input autoFocus inputMode="numeric" autoComplete="one-time-code" className="max-w-[200px] text-center font-ui-mono text-heading tracking-[0.3em]" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" />
              {confirm.error && <p className="text-body text-destructive">{confirm.error.message}</p>}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button disabled={code.length !== 6 || confirm.isPending} onClick={() => confirm.mutate({ code })}>
                {confirm.isPending && <Loader2 className="animate-spin" />}
                Enable
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default function ProfilePage() {
  const { me } = useDashboard()
  const utils = api.useUtils()
  const confirm = useConfirm()
  const sessions = api.auth.sessions.useQuery()
  const [name, setName] = useState('')
  const [passwords, setPasswords] = useState({ current: '', next: '', repeat: '' })
  const [twoFactor, setTwoFactor] = useState(false)
  const [disablePassword, setDisablePassword] = useState<string | null>(null)
  useEffect(() => setName(me?.user?.name ?? ''), [me?.user?.name])
  const profile = api.auth.updateProfile.useMutation({ onSuccess: async () => (await utils.auth.me.invalidate(), toast.success('Profile saved')) })
  const password = api.auth.changePassword.useMutation({ onSuccess: async () => (setPasswords({ current: '', next: '', repeat: '' }), await utils.auth.sessions.invalidate(), toast.success('Password changed', { description: 'Your other sessions were signed out.' })) })
  const disable = api.auth.disableTotp.useMutation({ onSuccess: async () => (await utils.auth.me.invalidate(), setDisablePassword(null), toast.success('Two-step authentication disabled')) })
  const revoke = api.auth.revokeSession.useMutation({ onSuccess: () => utils.auth.sessions.invalidate() })
  const revokeOthers = api.auth.revokeOtherSessions.useMutation({ onSuccess: async () => (await utils.auth.sessions.invalidate(), toast.success('Other sessions signed out')) })
  const user = me?.user

  return (
    <>
      <PageHeader breadcrumb={{ label: 'Settings', href: '/dashboard/settings' }} title="Profile & security" />
      <div className="max-w-[760px]">
        <Section title="Profile" size="md">
          <Card>
            <FormGrid>
              <Field label="Name">
                <Input value={name} onChange={event => setName(event.target.value)} />
              </Field>
              <Field label="Email" hint="Contact a server admin to change it.">
                <Input value={user?.email ?? ''} disabled />
              </Field>
            </FormGrid>
            <div className="flex justify-end">
              <Button disabled={name === (user?.name ?? '') || profile.isPending} onClick={() => profile.mutate({ name })}>
                Save
              </Button>
            </div>
          </Card>
        </Section>

        <Section title="Two-step authentication" size="md">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {user?.totpEnabled ? <ShieldCheck className="h-5 w-5 text-status-success-fg" /> : <ShieldOff className="h-5 w-5 text-status-warning-fg" />}
                <div>
                  <div className="text-body font-semibold text-ink">{user?.totpEnabled ? 'Enabled' : 'Not enabled'}</div>
                  <div className="text-caption text-secondary-text">{user?.totpEnabled ? 'A code from your authenticator app is required at sign-in.' : 'Strongly recommended: your account controls where payments go.'}</div>
                </div>
              </div>
              {user?.totpEnabled ? (
                <Button variant="outline" onClick={() => setDisablePassword('')}>
                  Disable
                </Button>
              ) : (
                <Button onClick={() => setTwoFactor(true)}>Set up</Button>
              )}
            </div>
          </Card>
        </Section>

        <Section title="Password" size="md">
          <Card>
            <Field label="Current password">
              <Input type="password" autoComplete="current-password" value={passwords.current} onChange={event => setPasswords({ ...passwords, current: event.target.value })} />
            </Field>
            <FormGrid>
              <Field label="New password" hint="At least 10 characters.">
                <Input type="password" autoComplete="new-password" value={passwords.next} onChange={event => setPasswords({ ...passwords, next: event.target.value })} />
              </Field>
              <Field label="Repeat new password" error={passwords.repeat && passwords.repeat !== passwords.next ? 'Passwords do not match' : undefined}>
                <Input type="password" autoComplete="new-password" value={passwords.repeat} onChange={event => setPasswords({ ...passwords, repeat: event.target.value })} />
              </Field>
            </FormGrid>
            {password.error && <p className="text-body text-destructive">{password.error.message}</p>}
            <div className="flex justify-end">
              <Button disabled={!passwords.current || passwords.next.length < 10 || passwords.next !== passwords.repeat || password.isPending} onClick={() => password.mutate({ current: passwords.current, next: passwords.next })}>
                {password.isPending && <Loader2 className="animate-spin" />}
                Change password
              </Button>
            </div>
          </Card>
        </Section>

        <Section title="Active sessions" size="md" actions={(sessions.data?.length ?? 0) > 1 && <Button variant="outline" size="sm" onClick={() => revokeOthers.mutate()}><LogOut /> Sign out other sessions</Button>}>
          <div className="flex flex-col divide-y divide-border rounded-lg bg-white shadow-[0_0_0_1px_var(--border)]">
            {sessions.data?.map(session => (
              <div key={session.id} className="flex items-center gap-3 px-4 py-3">
                <Laptop className="h-4 w-4 shrink-0 text-subdued" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-body text-ink">
                    {describeAgent(session.userAgent)} {session.current && <Badge variant="success">This device</Badge>}
                  </div>
                  <div className="text-caption text-secondary-text">
                    {session.ip || 'Unknown IP'} · active {formatRelative(session.lastSeenAt)}
                  </div>
                </div>
                {!session.current && (
                  <Button variant="ghost" size="sm" onClick={async () => (await confirm({ title: 'Sign out this session?', confirmLabel: 'Sign out' })) && revoke.mutate({ id: session.id })}>
                    Sign out
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Section>
      </div>

      <TwoFactorDialog open={twoFactor} onOpenChange={setTwoFactor} />
      <Dialog open={disablePassword !== null} onOpenChange={open => !open && setDisablePassword(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Disable two-step authentication</DialogTitle>
            <DialogDescription>Confirm with your password.</DialogDescription>
          </DialogHeader>
          <Input type="password" autoFocus value={disablePassword ?? ''} onChange={event => setDisablePassword(event.target.value)} />
          {disable.error && <p className="text-body text-destructive">{disable.error.message}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisablePassword(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={!disablePassword || disable.isPending} onClick={() => disable.mutate({ password: disablePassword! })}>
              Disable
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
