import nodemailer, { type Transporter } from 'nodemailer'
import { db, type OutboxMessage } from '@zpay/db'
import { decrypt, encrypt } from '../lib/encryption'
import { env } from '../lib/env'
import { invalid, notFound } from '../lib/errors'
import { newId } from '../lib/ids'
import { audit } from './audit'
import type { Ctx } from './context'
import { appUrl, renderEmail } from './emails'
import { EVENT_TYPES } from './events'
import { requirePermission } from './guard'
import { getServerSetting } from './server'

export type ChannelType = 'email' | 'telegram' | 'discord' | 'slack'
export type ChannelInput = { type: ChannelType; name?: string; events: string[]; config: { to?: string; botToken?: string; chatId?: string; webhookUrl?: string } }

const buildConfig = (input: ChannelInput) => {
  switch (input.type) {
    case 'email':
      if (!input.config.to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.config.to)) throw invalid('invalid_email', 'Enter an email address', 'to')
      return { to: input.config.to.trim().toLowerCase() }
    case 'telegram':
      if (!input.config.botToken || !/^\d+:[\w-]{30,}$/.test(input.config.botToken)) throw invalid('invalid_bot_token', 'Paste the token given by @BotFather', 'botToken')
      if (!input.config.chatId) throw invalid('chat_required', 'Enter the chat id', 'chatId')
      return { botTokenEncrypted: encrypt(input.config.botToken), chatId: input.config.chatId.trim() }
    case 'discord':
    case 'slack': {
      const expected = input.type === 'discord' ? /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\// : /^https:\/\/hooks\.slack\.com\//
      if (!input.config.webhookUrl || !expected.test(input.config.webhookUrl)) throw invalid('invalid_webhook_url', `Paste a ${input.type} incoming webhook URL`, 'webhookUrl')
      return { webhookUrlEncrypted: encrypt(input.config.webhookUrl) }
    }
  }
}

const validateEvents = (events: string[]) => {
  for (const type of events) if (type !== '*' && !(type in EVENT_TYPES)) throw invalid('invalid_event', `Unknown event ${type}`, 'events')
  return events.length ? events : ['invoice.paid']
}

export const createChannel = async (ctx: Ctx, input: ChannelInput) => {
  requirePermission(ctx, 'settings:write')
  const channel = await db.notificationChannel.create({
    data: { id: newId('channel'), storeId: ctx.storeId, type: input.type, name: input.name ?? input.type, config: buildConfig(input), events: validateEvents(input.events) },
  })
  await audit(ctx, 'notification_channel.created', { type: 'notification_channel', id: channel.id }, { type: input.type })
  return channel
}

export const listChannels = async (ctx: Ctx) => {
  const channels = await db.notificationChannel.findMany({ where: { storeId: ctx.storeId }, orderBy: { createdAt: 'asc' } })
  // never return secrets to the dashboard
  return channels.map(channel => ({ ...channel, config: channel.type === 'email' ? channel.config : { chatId: (channel.config as { chatId?: string }).chatId ?? null, configured: true } }))
}

export const updateChannel = async (ctx: Ctx, id: string, patch: { events?: string[]; enabled?: boolean; name?: string }) => {
  requirePermission(ctx, 'settings:write')
  const channel = await db.notificationChannel.findFirst({ where: { id, storeId: ctx.storeId } })
  if (!channel) throw notFound('notification channel', id)
  return db.notificationChannel.update({
    where: { id },
    data: { ...(patch.events ? { events: validateEvents(patch.events) } : {}), ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}), ...(patch.name ? { name: patch.name } : {}) },
  })
}

export const deleteChannel = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'settings:write')
  await db.notificationChannel.deleteMany({ where: { id, storeId: ctx.storeId } })
}

export const sendTestNotification = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'settings:write')
  const channel = await db.notificationChannel.findFirst({ where: { id, storeId: ctx.storeId } })
  if (!channel) throw notFound('notification channel', id)
  const message = await db.outboxMessage.create({
    data: { id: newId('outbox'), kind: channel.type, payload: { channelId: channel.id, title: 'ZPay test notification', body: 'Notifications are working 🎉', link: '/dashboard', livemode: ctx.livemode, eventType: 'webhook.test' } },
  })
  return deliverOutboxMessage(message)
}

// ───────────── In-app notification center ─────────────

export const listNotifications = (ctx: Ctx, take = 30) => db.notification.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode }, orderBy: { createdAt: 'desc' }, take })
export const unreadCount = (ctx: Ctx) => db.notification.count({ where: { storeId: ctx.storeId, livemode: ctx.livemode, readAt: null } })
export const markNotificationRead = (ctx: Ctx, id: string) => db.notification.updateMany({ where: { id, storeId: ctx.storeId }, data: { readAt: new Date() } })
export const markAllNotificationsRead = (ctx: Ctx) => db.notification.updateMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode, readAt: null }, data: { readAt: new Date() } })

// ───────────── Outbox delivery (worker) ─────────────

let transporter: { url: string; instance: Transporter } | null = null

const smtpUrl = async () => {
  if (env.smtpUrl) return env.smtpUrl
  const stored = await getServerSetting<{ url?: string; urlEncrypted?: string }>('smtp')
  return stored?.urlEncrypted ? decrypt(stored.urlEncrypted) : (stored?.url ?? '')
}
const smtpFrom = async () => (await getServerSetting<{ from?: string }>('smtp'))?.from || env.smtpFrom

const mailer = async () => {
  const url = await smtpUrl()
  if (!url) return null
  if (!transporter || transporter.url !== url) transporter = { url, instance: nodemailer.createTransport(url) }
  return transporter.instance
}

const OUTBOX_RETRY_MS = [30_000, 2 * 60_000, 10 * 60_000, 60 * 60_000, 6 * 60 * 60_000]

export const deliverOutboxMessage = async (message: OutboxMessage) => {
  const payload = message.payload as Record<string, string | boolean>
  try {
    if (message.kind === 'email' && payload.to && payload.html) {
      const transport = await mailer()
      if (!transport) throw new Error('SMTP is not configured (SMTP_URL or Admin → Email)')
      await transport.sendMail({ from: await smtpFrom(), to: String(payload.to), subject: String(payload.subject), html: String(payload.html), text: String(payload.text) })
    } else {
      const channel = payload.channelId ? await db.notificationChannel.findUnique({ where: { id: String(payload.channelId) } }) : null
      if (!channel) throw new Error('Notification channel removed')
      const link = appUrl(String(payload.link ?? '/dashboard'))
      const prefix = payload.livemode === false ? '[TEST] ' : ''
      const config = channel.config as Record<string, string>
      if (channel.type === 'email') {
        const transport = await mailer()
        if (!transport) throw new Error('SMTP is not configured')
        const { html, text } = renderEmail({ subject: `${prefix}${payload.title}`, heading: String(payload.title), paragraphs: [String(payload.body)], action: { label: 'Open dashboard', url: link } })
        await transport.sendMail({ from: await smtpFrom(), to: config.to, subject: `${prefix}${payload.title}`, html, text })
      } else if (channel.type === 'telegram') {
        const response = await fetch(`https://api.telegram.org/bot${decrypt(config.botTokenEncrypted!)}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: config.chatId, text: `${prefix}*${payload.title}*\n${payload.body}\n${link}`, parse_mode: 'Markdown', disable_web_page_preview: true }),
          signal: AbortSignal.timeout(10_000),
        })
        if (!response.ok) throw new Error(`Telegram HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`)
      } else {
        const url = decrypt(config.webhookUrlEncrypted!)
        const body = channel.type === 'discord' ? { content: `${prefix}**${payload.title}**\n${payload.body}\n${link}` } : { text: `${prefix}*${payload.title}*\n${payload.body}\n<${link}|Open dashboard>` }
        const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) })
        if (!response.ok) throw new Error(`${channel.type} HTTP ${response.status}`)
      }
      if (channel.lastError) await db.notificationChannel.update({ where: { id: channel.id }, data: { lastError: '' } })
    }
    return db.outboxMessage.update({ where: { id: message.id }, data: { status: 'sent', sentAt: new Date(), attempts: message.attempts + 1, error: '' } })
  } catch (error) {
    const attempts = message.attempts + 1
    const retry = OUTBOX_RETRY_MS[attempts - 1]
    const text = (error as Error).message.slice(0, 500)
    if (payload.channelId) await db.notificationChannel.updateMany({ where: { id: String(payload.channelId) }, data: { lastError: text } })
    return db.outboxMessage.update({
      where: { id: message.id },
      data: { attempts, error: text, status: retry === undefined ? 'failed' : 'pending', nextAttemptAt: new Date(Date.now() + (retry ?? 0)) },
    })
  }
}

export const processOutbox = async (batch = 20) => {
  const due = await db.outboxMessage.findMany({ where: { status: 'pending', nextAttemptAt: { lte: new Date() } }, orderBy: { nextAttemptAt: 'asc' }, take: batch })
  let processed = 0
  for (const message of due) {
    const claimed = await db.outboxMessage.updateMany({ where: { id: message.id, status: 'pending', nextAttemptAt: message.nextAttemptAt }, data: { nextAttemptAt: new Date(Date.now() + 120_000) } })
    if (claimed.count !== 1) continue
    await deliverOutboxMessage(message)
    processed++
  }
  return processed
}

export const testSmtp = async (to: string) => {
  const transport = await mailer()
  if (!transport) throw invalid('smtp_not_configured', 'Configure SMTP first')
  const { html, text } = renderEmail({ subject: 'ZPay SMTP test', heading: 'Email is working', paragraphs: ['This test message was sent from your ZPay server.'] })
  await transport.sendMail({ from: await smtpFrom(), to, subject: 'ZPay SMTP test', html, text })
}
