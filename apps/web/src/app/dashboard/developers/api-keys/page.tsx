'use client'

import { KeyRound, Loader2, MoreHorizontal, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useDashboard } from '@/components/layout/shell/DashboardContext'
import { SecretBox } from '@/components/shared/CodeBlock'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { CopyButton } from '@/components/shared/crypto'
import { ChoiceCard, Field, SimpleSelect } from '@/components/shared/form'
import { EmptyState, formatDate, formatRelative, fromUnix } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api, type RouterOutputs } from '@/lib/trpc'

type ApiKey = RouterOutputs['developers']['apiKeys'][number]
type KeyType = 'secret' | 'restricted' | 'publishable'

const TYPE_META: Record<KeyType, { label: string; description: string }> = {
  secret: { label: 'Secret key', description: 'Full API access from your server. Never expose it in a browser or app.' },
  restricted: { label: 'Restricted key', description: 'Only the permissions you choose. Ideal for plugins and third-party tools.' },
  publishable: { label: 'Publishable key', description: 'Safe in browsers: can only create checkout sessions from existing prices.' },
}

const CreateKeyDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const scopes = api.developers.scopes.useQuery(undefined, { enabled: open })
  const [type, setType] = useState<KeyType>('secret')
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<string[]>(['payments:read'])
  const [token, setToken] = useState<string | null>(null)
  const create = api.developers.createApiKey.useMutation({ onSuccess: async result => (await utils.developers.invalidate(), setToken(result.token)) })
  const close = () => {
    onOpenChange(false)
    setTimeout(() => (setToken(null), setName(''), setType('secret')), 200)
  }
  return (
    <Dialog open={open} onOpenChange={value => !value && close()}>
      <DialogContent className="sm:max-w-[560px]">
        {token ? (
          <>
            <DialogHeader>
              <DialogTitle>Your new {TYPE_META[type].label.toLowerCase()}</DialogTitle>
              <DialogDescription>{type === 'publishable' ? 'You can see this key again at any time.' : 'Copy it now: for your security it is shown only once and stored hashed.'}</DialogDescription>
            </DialogHeader>
            <SecretBox label={name || TYPE_META[type].label} value={token} />
            <DialogFooter>
              <Button onClick={close}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Create API key</DialogTitle>
              <DialogDescription>Keys are scoped to this store and to the current mode.</DialogDescription>
            </DialogHeader>
            <div className="-mx-1 flex max-h-[60vh] flex-col gap-4 overflow-y-auto px-1 py-1">
              <div className="flex flex-col gap-2">
                {(Object.keys(TYPE_META) as KeyType[]).map(value => (
                  <ChoiceCard key={value} selected={type === value} onSelect={() => setType(value)} title={TYPE_META[value].label} description={TYPE_META[value].description} />
                ))}
              </div>
              <Field label="Name" optional>
                <Input value={name} onChange={event => setName(event.target.value)} placeholder="WooCommerce plugin" />
              </Field>
              {type === 'restricted' && (
                <Field label="Permissions">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(scopes.data ?? []).map(scope => (
                      <label key={scope.scope} className="flex items-start gap-2 text-body text-copy">
                        <Checkbox className="mt-0.5" checked={selected.includes(scope.scope)} onCheckedChange={checked => setSelected(current => (checked === true ? [...current, scope.scope] : current.filter(entry => entry !== scope.scope)))} />
                        <span>
                          <span className="block text-ink">{scope.label}</span>
                          <span className="block font-ui-mono text-caption text-subdued">{scope.scope}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </Field>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button disabled={create.isPending || (type === 'restricted' && !selected.length)} onClick={() => create.mutate({ type, name: name || undefined, scopes: type === 'restricted' ? selected : undefined })}>
                {create.isPending && <Loader2 className="animate-spin" />}
                Create key
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

const RollDialog = ({ apiKey, onOpenChange }: { apiKey: ApiKey | null; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const [grace, setGrace] = useState('24')
  const [token, setToken] = useState<string | null>(null)
  const roll = api.developers.rollApiKey.useMutation({ onSuccess: async result => (await utils.developers.invalidate(), setToken(result.token)) })
  const close = () => (onOpenChange(false), setTimeout(() => setToken(null), 200))
  return (
    <Dialog open={Boolean(apiKey)} onOpenChange={value => !value && close()}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{token ? 'New key generated' : 'Roll API key'}</DialogTitle>
          <DialogDescription>{token ? 'Deploy it, then let the old key expire.' : 'A new key is created and the current one keeps working for the grace period, so you can deploy without downtime.'}</DialogDescription>
        </DialogHeader>
        {token ? (
          <SecretBox label="New key" value={token} />
        ) : (
          <Field label="Old key stops working">
            <SimpleSelect value={grace} onChange={setGrace} options={[{ value: '0', label: 'Now' }, { value: '1', label: 'In 1 hour' }, { value: '24', label: 'In 24 hours' }, { value: '72', label: 'In 3 days' }, { value: '168', label: 'In 7 days' }]} />
          </Field>
        )}
        <DialogFooter>
          {token ? (
            <Button onClick={close}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button disabled={roll.isPending} onClick={() => apiKey && roll.mutate({ id: apiKey.id, graceHours: Number(grace) })}>
                {roll.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />} Roll key
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function ApiKeysPage() {
  const { livemode } = useDashboard()
  const confirm = useConfirm()
  const utils = api.useUtils()
  const keys = api.developers.apiKeys.useQuery()
  const [creating, setCreating] = useState(false)
  const [rolling, setRolling] = useState<ApiKey | null>(null)
  const revoke = api.developers.revokeApiKey.useMutation({ onSuccess: async () => (await utils.developers.invalidate(), toast.success('Key revoked')) })
  const active = (keys.data ?? []).filter(key => !key.revoked)

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-body text-secondary-text">
          {livemode ? 'Live keys move real funds.' : 'Test keys only see test data and testnets.'} Authenticate with <code className="font-ui-mono text-caption">Authorization: Bearer sk_…</code> or HTTP basic auth.
        </p>
        <Button onClick={() => setCreating(true)}>
          <Plus /> Create key
        </Button>
      </div>
      {keys.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : !active.length ? (
        <EmptyState icon={<KeyRound />} title="No API keys" description="Create a secret key to integrate ZPay with your backend, or a restricted key for a plugin." action={<Button onClick={() => setCreating(true)}><Plus /> Create key</Button>} />
      ) : (
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Token</TableHead>
              <TableHead>Permissions</TableHead>
              <TableHead>Last used</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {active.map(key => (
              <TableRow key={key.id}>
                <TableCell>
                  <span className="block font-semibold text-ink">{key.name || TYPE_META[key.type as KeyType]?.label}</span>
                  <span className="block text-caption text-subdued">{TYPE_META[key.type as KeyType]?.label}</span>
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-1 font-ui-mono text-caption text-copy">
                    {key.token ?? `${key.prefix}••••••••`}
                    {key.token && <CopyButton value={key.token} label="Copy key" />}
                  </span>
                  {key.expires_at && <Badge variant="warning" className="mt-1">Expires {formatRelative(key.expires_at)}</Badge>}
                </TableCell>
                <TableCell className="max-w-[260px] text-caption text-copy">{key.type === 'restricted' ? key.scopes.join(', ') : key.type === 'publishable' ? 'checkout:create' : 'All'}</TableCell>
                <TableCell className="text-secondary-text">{key.last_used_at ? formatRelative(key.last_used_at) : 'Never'}</TableCell>
                <TableCell className="text-secondary-text">{formatDate(fromUnix(key.created))}</TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label="Key actions">
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {key.type !== 'publishable' && (
                        <DropdownMenuItem onSelect={() => setRolling(key)}>
                          <RefreshCw /> Roll key
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive" onSelect={async () => (await confirm({ title: 'Revoke this key?', description: 'Requests using it fail immediately with 401. This cannot be undone.', confirmLabel: 'Revoke key', destructive: true })) && revoke.mutate({ id: key.id })}>
                        <Trash2 /> Revoke
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <CreateKeyDialog open={creating} onOpenChange={setCreating} />
      <RollDialog apiKey={rolling} onOpenChange={value => !value && setRolling(null)} />
    </>
  )
}
