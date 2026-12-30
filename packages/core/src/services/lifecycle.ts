import { db, type DbClient, type Invoice } from '@zpay/db'
import { dec } from '../lib/money'
import { completeCheckoutSession } from './checkout'
import { adjustBalance, findOrCreateCustomer } from './customers'
import { queueEmail } from './emails'
import { emitEvent } from './events'
import { loadStoreSettings, onInvoiceTransition, type Transition } from './invoices'
import { createRefundInternal } from './refunds'
import { hostedInvoiceUrl, serializeSubscription } from './serialize'
import { onSubscriptionInvoicePaid } from './subscriptions'

let installed = false

/** Wires invoice transitions to their business side effects (idempotent). */
export const installLifecycle = () => {
  if (installed) return
  installed = true
  onInvoiceTransition(handleTransition)
}

const handleTransition = async (client: DbClient, invoice: Invoice, transition: Transition) => {
  const ctx = { storeId: invoice.storeId, livemode: invoice.livemode }
  const becamePaid = transition.to === 'paid' && transition.from !== 'paid'

  if (becamePaid) {
    if (invoice.kind === 'topup' && invoice.customerId) {
      await adjustBalance(client, ctx, { customerId: invoice.customerId, currency: invoice.currency, amount: invoice.amount, type: 'topup', description: `Top-up · invoice ${invoice.number}`, invoiceId: invoice.id })
    }
    if (invoice.subscriptionId) {
      await onSubscriptionInvoicePaid(client, invoice)
    } else if (invoice.checkoutSessionId) {
      await completeCheckoutSession(client, invoice.checkoutSessionId)
    }
    await sendReceipt(client, invoice)
  }

  // Overpayments are handled once per excess amount (late extra payments add to it).
  if (['paid', 'processing'].includes(transition.to) && invoice.status === 'paid') {
    const excess = dec(invoice.amountPaid).minus(dec(invoice.amount).minus(invoice.amountFromBalance))
    const pending = excess.minus(invoice.overpaymentHandled)
    if (pending.gt(dec(invoice.amount).mul(0.005)) && pending.gt(0)) await handleOverpayment(client, invoice, pending)
  }

  if (transition.to === 'expired' && invoice.subscriptionId && invoice.billingReason === 'subscription_create') {
    const subscription = await client.subscription.findUnique({ where: { id: invoice.subscriptionId } })
    if (subscription?.status === 'incomplete') {
      const updated = await client.subscription.update({ where: { id: subscription.id }, data: { status: 'canceled', canceledAt: new Date(), endedAt: new Date(), cancellationReason: 'incomplete_expired', nextActionAt: null } })
      await emitEvent(client, ctx, 'subscription.canceled', serializeSubscription(updated))
    }
  }
}

const handleOverpayment = async (client: DbClient, invoice: Invoice, excess: ReturnType<typeof dec>) => {
  const settings = await loadStoreSettings(client, invoice.storeId)
  const ctx = { storeId: invoice.storeId, livemode: invoice.livemode }
  if (settings.overpaymentPolicy === 'keep') {
    await client.invoice.update({ where: { id: invoice.id }, data: { overpaymentHandled: { increment: excess.toFixed() } } })
    return
  }
  if (settings.overpaymentPolicy === 'credit_balance') {
    let customerId = invoice.customerId
    if (!customerId && invoice.customerEmail) customerId = (await findOrCreateCustomer(client, { ...ctx, actor: { type: 'system' } }, { email: invoice.customerEmail })).id
    if (customerId) {
      await adjustBalance(client, ctx, { customerId, currency: invoice.currency, amount: excess, type: 'overpayment', description: `Overpayment on invoice ${invoice.number}`, invoiceId: invoice.id })
      await client.invoice.update({ where: { id: invoice.id }, data: { overpaymentHandled: { increment: excess.toFixed() }, ...(invoice.customerId ? {} : { customerId }) } })
      return
    }
  }
  // refund policy, or credit impossible without a customer: open a refund claim link
  await createRefundInternal(client, invoice, { amount: excess.toFixed(), reason: 'overpayment', note: 'Automatic refund of the overpaid amount' })
  await client.invoice.update({ where: { id: invoice.id }, data: { overpaymentHandled: { increment: excess.toFixed() } } })
}

const sendReceipt = async (client: DbClient, invoice: Invoice) => {
  if (!invoice.customerEmail) return
  const settings = await loadStoreSettings(client, invoice.storeId)
  if (!settings.sendReceipts) return
  const paid = await client.payment.findMany({ where: { invoiceId: invoice.id, status: 'confirmed' } })
  await queueEmail(
    invoice.customerEmail,
    {
      subject: `Receipt from ${settings.name} · ${invoice.number}`,
      heading: `Thanks for your payment`,
      paragraphs: [
        `${settings.name} received ${dec(invoice.amount).toFixed()} ${invoice.currency} for invoice ${invoice.number}.`,
        ...paid.map(payment => `${payment.asset}: transaction ${payment.txid.slice(0, 18)}…`),
      ],
      action: { label: 'View receipt', url: `${hostedInvoiceUrl(invoice.id)}?receipt=1` },
      brandColor: settings.brandColor,
      brandName: settings.name,
    },
    client,
  )
}

export const ensureLifecycle = () => {
  installLifecycle()
  return db
}
