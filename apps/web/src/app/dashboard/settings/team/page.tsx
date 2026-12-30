'use client'

import { Copy, Loader2, Trash2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useCan } from '@/components/layout/shell/DashboardContext'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { Field, SimpleSelect } from '@/components/shared/form'
import { formatDate, formatRelative, PageHeader, Section } from '@/components/shared/page'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/trpc'

type Role = 'owner' | 'admin' | 'developer' | 'analyst' | 'support'

const ROLES: Array<{ value: Role; label: string; description: string }> = [
  { value: 'owner', label: 'Owner', description: 'Everything, including deleting the store and managing owners.' },
  { value: 'admin', label: 'Administrator', description: 'Everything except deleting the store: wallets, payouts, settings, team.' },
  { value: 'developer', label: 'Developer', description: 'API keys, webhooks, products & links, checkout design; reads payments.' },
  { value: 'analyst', label: 'Analyst', description: 'Read-only access to payments, customers and reports.' },
  { value: 'support', label: 'Support', description: 'Payment requests, customers, refunds and subscriptions; no wallets, payouts or keys.' },
]

const InviteDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('developer')
  const [link, setLink] = useState<string | null>(null)
  const invite = api.stores.invite.useMutation({ onSuccess: async result => (await utils.stores.members.invalidate(), setLink(result.url)) })
  const close = () => (onOpenChange(false), setTimeout(() => (setLink(null), setEmail(''), invite.reset()), 200))
  return (
    <Dialog open={open} onOpenChange={value => !value && close()}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{link ? 'Invitation sent' : 'Invite a teammate'}</DialogTitle>
          <DialogDescription>{link ? `${email} received an email. You can also share this link (valid 7 days).` : 'They get access to this store only.'}</DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="flex min-w-0 items-center gap-2 rounded-md bg-surface-subdued px-3 py-2">
            <span className="min-w-0 flex-1 truncate font-ui-mono text-caption">{link}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Copy link" onClick={async () => (await navigator.clipboard.writeText(link), toast.success('Link copied'))}>
              <Copy />
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Field label="Email">
              <Input type="email" autoFocus value={email} onChange={event => setEmail(event.target.value.trim())} placeholder="alex@example.com" />
            </Field>
            <Field label="Role" hint={ROLES.find(entry => entry.value === role)?.description}>
              <SimpleSelect value={role} onChange={value => setRole(value as Role)} options={ROLES.map(entry => ({ value: entry.value, label: entry.label }))} />
            </Field>
            {invite.error && <p className="text-body text-destructive">{invite.error.message}</p>}
          </div>
        )}
        <DialogFooter>
          {link ? (
            <Button onClick={close}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button disabled={!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || invite.isPending} onClick={() => invite.mutate({ email, role })}>
                {invite.isPending && <Loader2 className="animate-spin" />}
                Send invitation
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function TeamPage() {
  const utils = api.useUtils()
  const confirm = useConfirm()
  const canManage = useCan('team:write')
  const team = api.stores.members.useQuery()
  const [inviting, setInviting] = useState(false)
  const refresh = () => utils.stores.members.invalidate()
  const updateRole = api.stores.updateRole.useMutation({ onSuccess: async () => (await refresh(), toast.success('Role updated')) })
  const remove = api.stores.removeMember.useMutation({ onSuccess: async () => (await refresh(), toast.success('Member removed')) })
  const revoke = api.stores.revokeInvitation.useMutation({ onSuccess: async () => (await refresh(), toast.success('Invitation revoked')) })

  return (
    <>
      <PageHeader breadcrumb={{ label: 'Settings', href: '/dashboard/settings' }} title="Team" description="Everyone with access to this store, and what they can do." actions={canManage && <Button onClick={() => setInviting(true)}><UserPlus /> Invite</Button>} />
      {team.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <>
          <Section title="Members" size="md">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {team.data?.members.map(member => (
                  <TableRow key={member.id}>
                    <TableCell>
                      <span className="flex items-center gap-2.5">
                        <Avatar className="h-7 w-7">
                          <AvatarFallback className="text-caption">{(member.user.name || member.user.email)[0]?.toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <span>
                          <span className="block font-semibold text-ink">
                            {member.user.name || member.user.email} {member.isYou && <Badge variant="neutral">You</Badge>}
                          </span>
                          {member.user.name && <span className="block text-caption text-subdued">{member.user.email}</span>}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="w-[200px]">
                      {canManage && !member.isYou ? (
                        <SimpleSelect value={member.role} onChange={role => updateRole.mutate({ membershipId: member.id, role: role as Role })} options={ROLES.map(entry => ({ value: entry.value, label: entry.label }))} />
                      ) : (
                        <span className="text-copy">{ROLES.find(entry => entry.value === member.role)?.label ?? member.role}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-secondary-text">{formatDate(member.createdAt)}</TableCell>
                    <TableCell>
                      {canManage && !member.isYou && (
                        <Button variant="ghost" size="icon-sm" aria-label="Remove member" onClick={async () => (await confirm({ title: `Remove ${member.user.email}?`, description: 'They lose access to this store immediately.', confirmLabel: 'Remove', destructive: true })) && remove.mutate({ membershipId: member.id })}>
                          <Trash2 />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Section>
          {!!team.data?.invitations.length && (
            <Section title="Pending invitations" size="md">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {team.data.invitations.map(invitation => (
                    <TableRow key={invitation.id}>
                      <TableCell className="text-ink">{invitation.email}</TableCell>
                      <TableCell className="text-copy">{ROLES.find(entry => entry.value === invitation.role)?.label}</TableCell>
                      <TableCell className="text-secondary-text">{formatRelative(invitation.expiresAt)}</TableCell>
                      <TableCell>
                        {canManage && (
                          <Button variant="ghost" size="icon-sm" aria-label="Revoke invitation" onClick={() => revoke.mutate({ id: invitation.id })}>
                            <Trash2 />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Section>
          )}
          <Section title="Roles" size="md">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {ROLES.map(entry => (
                <div key={entry.value} className="rounded-md bg-surface-subdued px-3 py-2">
                  <div className="text-body font-semibold text-ink">{entry.label}</div>
                  <div className="text-caption text-secondary-text">{entry.description}</div>
                </div>
              ))}
            </div>
          </Section>
        </>
      )}
      <InviteDialog open={inviting} onOpenChange={setInviting} />
    </>
  )
}
