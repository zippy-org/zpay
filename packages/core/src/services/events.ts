import { db, type DbClient } from '@zpay/db'
import { newId } from '../lib/ids'
import type { Ctx } from './context'

export const EVENT_TYPES = {
  'invoice.created': 'An invoice was created',
  'invoice.payment_detected': 'A payment was seen on-chain (unconfirmed)',
  'invoice.payment_confirmed': 'A payment reached its required confirmations',
  'invoice.processing': 'The full amount was received, waiting for confirmations',
  'invoice.paid': 'The invoice is paid and confirmed',
  'invoice.underpaid': 'A partial payment was received',
  'invoice.overpaid': 'More than the amount due was received',
  'invoice.paid_late': 'The invoice was paid after it expired',
  'invoice.expired': 'The invoice expired',
  'invoice.canceled': 'The invoice was canceled',
  'invoice.invalid': 'A payment was reorganized or never confirmed',
  'invoice.marked': 'The invoice status was changed manually',
  'checkout.session.completed': 'A checkout session was paid',
  'checkout.session.expired': 'A checkout session expired',
  'customer.created': 'A customer was created',
  'customer.updated': 'A customer was updated',
  'customer.deleted': 'A customer was deleted',
  'customer.balance_changed': 'A customer balance changed',
  'subscription.created': 'A subscription was created',
  'subscription.updated': 'A subscription changed',
  'subscription.renewed': 'A subscription period was paid',
  'subscription.trial_will_end': 'A trial ends in 3 days',
  'subscription.payment_reminder': 'A renewal invoice is waiting for payment',
  'subscription.past_due': 'A renewal was not paid on time',
  'subscription.canceled': 'A subscription was canceled',
  'refund.created': 'A refund was created',
  'refund.claimed': 'The customer submitted a refund address',
  'refund.sent': 'A refund was sent',
  'refund.canceled': 'A refund was canceled',
  'payout.created': 'A payout was created',
  'payout.approved': 'A payout was approved',
  'payout.sent': 'A payout was broadcast',
  'payout.failed': 'A payout failed',
  'payout.canceled': 'A payout was canceled',
  'product.created': 'A product was created',
  'product.updated': 'A product was updated',
  'price.created': 'A price was created',
  'payment_link.created': 'A payment link was created',
  'payment_link.updated': 'A payment link was updated',
  'sweep.completed': 'Deposit addresses were swept to the cold wallet',
  'webhook.test': 'Test event sent from the dashboard',
} as const

export type EventType = keyof typeof EVENT_TYPES

/** Events that also surface in the dashboard notification center. */
const NOTIFY: Partial<Record<EventType, (data: Record<string, unknown>) => { title: string; body: string; link: string }>> = {
  'invoice.paid': data => ({ title: `Payment received · ${data.amount} ${data.currency}`, body: `Invoice ${data.number} is paid.`, link: `/dashboard/payments/${data.id}` }),
  'invoice.underpaid': data => ({ title: 'Partial payment', body: `Invoice ${data.number} received ${data.amount_paid} of ${data.amount} ${data.currency}.`, link: `/dashboard/payments/${data.id}` }),
  'invoice.overpaid': data => ({ title: 'Overpayment received', body: `Invoice ${data.number} received ${data.amount_paid} ${data.currency}.`, link: `/dashboard/payments/${data.id}` }),
  'invoice.paid_late': data => ({ title: 'Late payment', body: `Invoice ${data.number} was paid after expiring.`, link: `/dashboard/payments/${data.id}` }),
  'invoice.invalid': data => ({ title: 'Invoice invalidated', body: `A payment of invoice ${data.number} was reorganized or never confirmed.`, link: `/dashboard/payments/${data.id}` }),
  'refund.claimed': data => ({ title: 'Refund ready to send', body: `A customer submitted their address for refund ${data.id}.`, link: '/dashboard/refunds' }),
  'subscription.past_due': data => ({ title: 'Subscription past due', body: `Subscription ${data.id} has an unpaid renewal.`, link: `/dashboard/subscriptions/${data.id}` }),
  'subscription.canceled': data => ({ title: 'Subscription canceled', body: `Subscription ${data.id} was canceled.`, link: `/dashboard/subscriptions/${data.id}` }),
}

const jsonSafe = (value: unknown) => JSON.parse(JSON.stringify(value, (_, inner) => (typeof inner === 'bigint' ? inner.toString() : inner)))

/**
 * Persists an event and fans it out to webhook endpoints, the notification center
 * and notification channels — in the caller's transaction (outbox pattern).
 */
export const emitEvent = async (
  client: DbClient,
  ctx: Pick<Ctx, 'storeId' | 'livemode'>,
  type: EventType,
  object: { object: string; id: string } & Record<string, unknown>,
) => {
  const data = jsonSafe(object)
  const event = await client.event.create({
    data: { id: newId('event'), storeId: ctx.storeId, livemode: ctx.livemode, type, objectType: object.object, objectId: object.id, data },
  })
  const endpoints = await client.webhookEndpoint.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode, status: 'enabled' } })
  const subscribed = endpoints.filter(endpoint => endpoint.enabledEvents.includes('*') || endpoint.enabledEvents.includes(type))
  if (subscribed.length) {
    await client.webhookDelivery.createMany({
      data: subscribed.map(endpoint => ({ id: newId('webhookDelivery'), endpointId: endpoint.id, eventId: event.id, status: 'pending', nextAttemptAt: new Date() })),
    })
  }
  const notify = NOTIFY[type]
  if (notify) {
    const message = notify(data)
    await client.notification.create({ data: { id: newId('notification'), storeId: ctx.storeId, livemode: ctx.livemode, type, ...message } })
    const channels = await client.notificationChannel.findMany({ where: { storeId: ctx.storeId, enabled: true } })
    const targets = channels.filter(channel => channel.events.includes('*') || channel.events.includes(type))
    if (targets.length) {
      await client.outboxMessage.createMany({
        data: targets.map(channel => ({
          id: newId('outbox'),
          kind: channel.type,
          payload: { channelId: channel.id, title: message.title, body: message.body, link: message.link, livemode: ctx.livemode, eventType: type },
        })),
      })
    }
  }
  return event
}

export const listEvents = async (ctx: Ctx, params: { limit?: number; startingAfter?: string; type?: string; objectId?: string } = {}) => {
  const take = Math.min(params.limit ?? 25, 100)
  const rows = await db.event.findMany({
    where: { storeId: ctx.storeId, livemode: ctx.livemode, ...(params.type ? { type: params.type } : {}), ...(params.objectId ? { objectId: params.objectId } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: take + 1,
    ...(params.startingAfter ? { cursor: { id: params.startingAfter }, skip: 1 } : {}),
  })
  return { data: rows.slice(0, take), hasMore: rows.length > take }
}
