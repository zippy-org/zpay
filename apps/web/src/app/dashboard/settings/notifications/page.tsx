'use client'

import { Bell, Loader2, Mail, MessageCircle, Plus, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { ChoiceCard, Field } from '@/components/shared/form'
import { EmptyState, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { eventLabel } from '@/lib/events'
import { api } from '@/lib/trpc'

type ChannelType = 'email' | 'telegram' | 'discord' | 'slack'

const TYPES: Record<ChannelType, { label: string; description: string }> = {
  email: { label: 'Email', description: 'Any address, sent through the server SMTP.' },
  telegram: { label: 'Telegram', description: 'A bot posts in a chat or channel.' },
  discord: { label: 'Discord', description: 'Incoming webhook of a channel.' },
  slack: { label: 'Slack', description: 'Incoming webhook of a channel.' },
}

/** Merchant-facing events worth a ping (the full list remains available to webhooks). */
const SUGGESTED = ['invoice.paid', 'invoice.underpaid', 'invoice.overpaid', 'invoice.paid_late', 'subscription.created', 'subscription.renewed', 'subscription.past_due', 'subscription.canceled', 'refund.claimed', 'payout.created', 'sweep.completed']

const ChannelDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const [type, setType] = useState<ChannelType>('email')
  const [name, setName] = useState('')
  const [config, setConfig] = useState({ to: '', botToken: '', chatId: '', webhookUrl: '' })
  const [events, setEvents] = useState<string[]>(['invoice.paid', 'invoice.underpaid', 'refund.claimed', 'subscription.past_due'])
  const create = api.notifications.createChannel.useMutation({
    onSuccess: async () => {
      await utils.notifications.invalidate()
      toast.success('Channel added', { description: 'Send a test message to check it.' })
      onOpenChange(false)
      setConfig({ to: '', botToken: '', chatId: '', webhookUrl: '' })
      setName('')
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Add a notification channel</DialogTitle>
          <DialogDescription>Get pinged on the events that matter, wherever your team is.</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 flex max-h-[65vh] flex-col gap-4 overflow-y-auto px-1 py-1">
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(TYPES) as ChannelType[]).map(value => (
              <ChoiceCard key={value} selected={type === value} onSelect={() => setType(value)} title={TYPES[value].label} description={TYPES[value].description} />
            ))}
          </div>
          <Field label="Name" optional>
            <Input value={name} onChange={event => setName(event.target.value)} placeholder={type === 'email' ? 'Finance team' : '#payments'} />
          </Field>
          {type === 'email' && (
            <Field label="Email address">
              <Input type="email" value={config.to} onChange={event => setConfig({ ...config, to: event.target.value.trim() })} placeholder="finance@example.com" />
            </Field>
          )}
          {type === 'telegram' && (
            <>
              <Field label="Bot token" hint="Create a bot with @BotFather and paste its token. Stored encrypted.">
                <Input className="font-ui-mono" value={config.botToken} onChange={event => setConfig({ ...config, botToken: event.target.value.trim() })} placeholder="123456:ABC-DEF…" />
              </Field>
              <Field label="Chat ID" hint="Add the bot to your group, then use @userinfobot or the group id (starts with -100…).">
                <Input className="font-ui-mono" value={config.chatId} onChange={event => setConfig({ ...config, chatId: event.target.value.trim() })} placeholder="-1001234567890" />
              </Field>
            </>
          )}
          {(type === 'discord' || type === 'slack') && (
            <Field label="Incoming webhook URL" hint="Stored encrypted.">
              <Input className="font-ui-mono" value={config.webhookUrl} onChange={event => setConfig({ ...config, webhookUrl: event.target.value.trim() })} placeholder={type === 'discord' ? 'https://discord.com/api/webhooks/…' : 'https://hooks.slack.com/services/…'} />
            </Field>
          )}
          <Field label="Notify me when">
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {SUGGESTED.map(type => (
                <label key={type} className="flex items-center gap-2 text-body text-copy">
                  <Checkbox checked={events.includes(type)} onCheckedChange={checked => setEvents(current => (checked === true ? [...current, type] : current.filter(entry => entry !== type)))} />
                  {eventLabel(type)}
                </label>
              ))}
            </div>
          </Field>
          {create.error && <p className="text-body text-destructive">{create.error.message}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!events.length || create.isPending} onClick={() => create.mutate({ type, name: name || undefined, events, config })}>
            {create.isPending && <Loader2 className="animate-spin" />}
            Add channel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function NotificationSettingsPage() {
  const utils = api.useUtils()
  const confirm = useConfirm()
  const channels = api.notifications.channels.useQuery()
  const [open, setOpen] = useState(false)
  const refresh = () => utils.notifications.invalidate()
  const update = api.notifications.updateChannel.useMutation({ onSuccess: refresh })
  const remove = api.notifications.deleteChannel.useMutation({ onSuccess: async () => (await refresh(), toast.success('Channel removed')) })
  const test = api.notifications.testChannel.useMutation({ onSuccess: result => (result.status === 'sent' ? toast.success('Test message sent') : toast.error('Test failed', { description: result.error ?? 'Check the channel configuration.' })) })

  return (
    <>
      <PageHeader breadcrumb={{ label: 'Settings', href: '/dashboard/settings' }} title="Notifications" description="The bell in the top bar always shows store activity. Add channels to be notified outside ZPay." actions={<Button onClick={() => setOpen(true)}><Plus /> Add channel</Button>} />
      {channels.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : !channels.data?.length ? (
        <EmptyState icon={<Bell />} title="No channel yet" description="Email, Telegram, Discord or Slack: know instantly when you get paid." action={<Button onClick={() => setOpen(true)}><Plus /> Add channel</Button>} />
      ) : (
        <div className="flex max-w-[820px] flex-col gap-3">
          {channels.data.map(channel => {
            const config = channel.config as { to?: string; chatId?: string | null }
            return (
              <div key={channel.id} className="flex flex-wrap items-center gap-4 rounded-lg bg-white p-4 shadow-[0_0_0_1px_var(--border)]">
                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-surface-subdued text-secondary-text">{channel.type === 'email' ? <Mail className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-body font-semibold text-ink">{channel.name || TYPES[channel.type as ChannelType]?.label}</div>
                  <div className="truncate text-caption text-secondary-text">
                    {TYPES[channel.type as ChannelType]?.label}
                    {config.to ? ` · ${config.to}` : config.chatId ? ` · chat ${config.chatId}` : ''} · {channel.events.includes('*') ? 'all events' : channel.events.map(eventLabel).join(', ')}
                  </div>
                  {channel.lastError && <div className="truncate text-caption text-destructive">Last error: {channel.lastError}</div>}
                </div>
                <Button variant="outline" size="sm" disabled={test.isPending} onClick={() => test.mutate({ id: channel.id })}>
                  <Send /> Test
                </Button>
                <Switch checked={channel.enabled} onCheckedChange={enabled => update.mutate({ id: channel.id, enabled })} aria-label="Enabled" />
                <Button variant="ghost" size="icon-sm" aria-label="Delete channel" onClick={async () => (await confirm({ title: 'Remove this channel?', confirmLabel: 'Remove', destructive: true })) && remove.mutate({ id: channel.id })}>
                  <Trash2 />
                </Button>
              </div>
            )
          })}
        </div>
      )}
      <ChannelDialog open={open} onOpenChange={setOpen} />
    </>
  )
}
