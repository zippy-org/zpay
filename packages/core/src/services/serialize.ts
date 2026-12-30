import type {
  ApiKey,
  BalanceTransaction,
  CheckoutSession,
  Coupon,
  Customer,
  CustomerBalance,
  Event,
  Invoice,
  Payment,
  PaymentLink,
  PaymentOption,
  Payout,
  Price,
  Product,
  PromotionCode,
  Refund,
  Subscription,
  Theme,
  Wallet,
  WebhookDelivery,
  WebhookEndpoint,
} from '@zpay/db'
import { explorerTxUrl, findAsset, type Network } from '../assets'
import { env } from '../lib/env'
import { dec, formatFiatAmount, fromAtomic, isFiat } from '../lib/money'

export const unix = (date: Date | null | undefined): number | null => (date ? Math.floor(date.getTime() / 1000) : null)

/** Fiat amounts get their minor digits ("49.90"); crypto-denominated ones are trimmed. */
export const money = (value: { toString(): string } | null | undefined, currency: string): string | null => {
  if (value === null || value === undefined) return null
  return isFiat(currency) ? formatFiatAmount(value, currency) : dec(value).toDecimalPlaces(8).toFixed()
}

const decimalsOf = (asset: string) => findAsset(asset)?.decimals ?? 8
const atomicString = (value: { toString(): string }) => dec(value).toFixed(0)

export const hostedInvoiceUrl = (id: string) => `${env.publicUrl}/pay/${id}`
export const checkoutSessionUrl = (id: string) => `${env.publicUrl}/c/${id}`
export const paymentLinkUrl = (slug: string) => `${env.publicUrl}/l/${slug}`
export const refundClaimUrl = (token: string) => `${env.publicUrl}/refund/${token}`

export const serializePaymentOption = (option: PaymentOption) => ({
  id: option.id,
  object: 'payment_option' as const,
  asset: option.asset,
  chain: option.chain,
  network: option.network,
  address: option.address,
  memo: option.memo || null,
  payment_uri: option.paymentUri,
  amount: fromAtomic(atomicString(option.amountAtomic), decimalsOf(option.asset)),
  amount_atomic: atomicString(option.amountAtomic),
  amount_fiat: dec(option.amountFiat).toFixed(),
  rate: dec(option.rate).toSignificantDigits(12).toFixed(),
  expires_at: unix(option.quoteExpiresAt),
  active: option.active,
  created: unix(option.createdAt),
})

export const serializePayment = (payment: Payment, currency?: string) => ({
  id: payment.id,
  object: 'payment' as const,
  livemode: payment.livemode,
  invoice: payment.invoiceId,
  asset: payment.asset,
  chain: payment.chain,
  network: payment.network,
  txid: payment.txid,
  output_index: payment.outputIndex,
  from: payment.fromAddress || null,
  to: payment.toAddress,
  amount: fromAtomic(atomicString(payment.amountAtomic), decimalsOf(payment.asset)),
  amount_atomic: atomicString(payment.amountAtomic),
  amount_fiat: currency ? money(payment.amountFiat, currency) : dec(payment.amountFiat).toFixed(),
  rate: dec(payment.rate).toSignificantDigits(12).toFixed(),
  confirmations: payment.confirmations,
  required_confirmations: payment.requiredConfirmations,
  status: payment.status,
  detected_by: payment.detectedBy,
  simulated: payment.simulated,
  wrong_network: payment.wrongNetwork,
  explorer_url: payment.txid.startsWith('internal:') || payment.simulated ? null : explorerTxUrl(payment.chain, payment.network as Network, payment.txid) || null,
  block_number: payment.blockNumber?.toString() ?? null,
  detected_at: unix(payment.detectedAt),
  confirmed_at: unix(payment.confirmedAt),
})

export type InvoiceWithRelations = Invoice & { options?: PaymentOption[]; payments?: Payment[] }

export const serializeInvoice = (invoice: InvoiceWithRelations) => {
  const due = dec(invoice.amount).minus(invoice.amountFromBalance)
  const remaining = due.minus(invoice.amountPaid)
  return {
    id: invoice.id,
    object: 'invoice' as const,
    livemode: invoice.livemode,
    number: invoice.number,
    status: invoice.status,
    exception: invoice.exception,
    kind: invoice.kind,
    billing_reason: invoice.billingReason,
    currency: invoice.currency,
    amount: money(invoice.amount, invoice.currency),
    amount_paid: money(invoice.amountPaid, invoice.currency),
    amount_confirmed: money(invoice.amountConfirmed, invoice.currency),
    amount_from_balance: money(invoice.amountFromBalance, invoice.currency),
    amount_remaining: money(remaining.isNegative() ? 0 : remaining, invoice.currency),
    description: invoice.description || null,
    order_id: invoice.orderId || null,
    line_items: invoice.lineItems,
    metadata: invoice.metadata,
    customer: invoice.customerId,
    customer_email: invoice.customerEmail || null,
    subscription: invoice.subscriptionId,
    checkout_session: invoice.checkoutSessionId,
    allowed_assets: invoice.allowedAssets,
    payment_tolerance_bps: invoice.toleranceBps,
    redirect_url: invoice.redirectUrl || null,
    locale: invoice.locale,
    theme: invoice.themeId,
    hosted_url: hostedInvoiceUrl(invoice.id),
    expires_at: unix(invoice.expiresAt),
    monitoring_until: unix(invoice.monitoringUntil),
    paid_at: unix(invoice.paidAt),
    canceled_at: unix(invoice.canceledAt),
    marked_reason: invoice.markedReason || null,
    created: unix(invoice.createdAt),
    payment_options: invoice.options?.filter(option => option.active).map(serializePaymentOption),
    payments: invoice.payments?.map(payment => serializePayment(payment, invoice.currency)),
  }
}

export const serializeProduct = (product: Product & { prices?: Price[] }) => ({
  id: product.id,
  object: 'product' as const,
  livemode: product.livemode,
  name: product.name,
  description: product.description || null,
  images: product.images,
  unit_label: product.unitLabel || null,
  active: product.active,
  metadata: product.metadata,
  created: unix(product.createdAt),
  updated: unix(product.updatedAt),
  prices: product.prices?.map(serializePrice),
})

export const serializePrice = (price: Price) => ({
  id: price.id,
  object: 'price' as const,
  livemode: price.livemode,
  product: price.productId,
  active: price.active,
  nickname: price.nickname || null,
  currency: price.currency,
  unit_amount: money(price.unitAmount, price.currency),
  custom_unit_amount: price.customUnitAmount ?? null,
  type: price.type,
  recurring: price.type === 'recurring' ? { interval: price.interval, interval_count: price.intervalCount, trial_period_days: price.trialDays || null } : null,
  metadata: price.metadata,
  created: unix(price.createdAt),
})

export const serializeCoupon = (coupon: Coupon) => ({
  id: coupon.id,
  object: 'coupon' as const,
  livemode: coupon.livemode,
  name: coupon.name,
  percent_off: coupon.percentOff ? dec(coupon.percentOff).toNumber() : null,
  amount_off: coupon.amountOff && coupon.currency ? money(coupon.amountOff, coupon.currency) : null,
  currency: coupon.currency,
  duration: coupon.duration,
  duration_in_cycles: coupon.durationInCycles,
  max_redemptions: coupon.maxRedemptions,
  times_redeemed: coupon.timesRedeemed,
  redeem_by: unix(coupon.redeemBy),
  valid: coupon.valid,
  metadata: coupon.metadata,
  created: unix(coupon.createdAt),
})

export const serializePromotionCode = (code: PromotionCode & { coupon?: Coupon }) => ({
  id: code.id,
  object: 'promotion_code' as const,
  livemode: code.livemode,
  code: code.code,
  coupon: code.coupon ? serializeCoupon(code.coupon) : code.couponId,
  active: code.active,
  max_redemptions: code.maxRedemptions,
  times_redeemed: code.timesRedeemed,
  expires_at: unix(code.expiresAt),
  first_time_transaction: code.firstTimeOnly,
  minimum_amount: code.minimumAmount ? dec(code.minimumAmount).toFixed() : null,
  created: unix(code.createdAt),
})

export const serializePaymentLink = (link: PaymentLink) => ({
  id: link.id,
  object: 'payment_link' as const,
  livemode: link.livemode,
  url: paymentLinkUrl(link.slug),
  slug: link.slug,
  active: link.active,
  name: link.name || null,
  line_items: link.lineItems,
  allow_promotion_codes: link.allowPromotionCodes,
  after_completion: link.afterCompletion,
  collect: link.collect,
  allowed_assets: link.allowedAssets,
  theme: link.themeId,
  max_redemptions: link.maxRedemptions,
  times_redeemed: link.timesRedeemed,
  metadata: link.metadata,
  created: unix(link.createdAt),
})

export const serializeCheckoutSession = (session: CheckoutSession) => ({
  id: session.id,
  object: 'checkout.session' as const,
  livemode: session.livemode,
  url: checkoutSessionUrl(session.id),
  status: session.status,
  mode: session.mode,
  currency: session.currency,
  line_items: session.lineItems,
  amount_subtotal: money(session.amountSubtotal, session.currency),
  amount_discount: money(session.amountDiscount, session.currency),
  amount_total: money(session.amountTotal, session.currency),
  customer: session.customerId,
  customer_email: session.customerEmail || null,
  customer_details: session.customerDetails,
  success_url: session.successUrl || null,
  cancel_url: session.cancelUrl || null,
  payment_link: session.paymentLinkId,
  invoice: session.invoiceId,
  subscription: session.subscriptionId,
  allow_promotion_codes: session.allowPromotionCodes,
  allowed_assets: session.allowedAssets,
  theme: session.themeId,
  locale: session.locale,
  client_reference_id: session.clientReferenceId || null,
  metadata: session.metadata,
  expires_at: unix(session.expiresAt),
  completed_at: unix(session.completedAt),
  created: unix(session.createdAt),
})

export const serializeCustomer = (customer: Customer & { balances?: CustomerBalance[] }) => ({
  id: customer.id,
  object: 'customer' as const,
  livemode: customer.livemode,
  email: customer.email || null,
  name: customer.name || null,
  phone: customer.phone || null,
  address: customer.address ?? null,
  metadata: customer.metadata,
  balances: customer.balances ? Object.fromEntries(customer.balances.map(balance => [balance.currency, money(balance.amount, balance.currency)])) : undefined,
  deleted: Boolean(customer.deletedAt),
  created: unix(customer.createdAt),
})

export const serializeBalanceTransaction = (entry: BalanceTransaction) => ({
  id: entry.id,
  object: 'customer_balance_transaction' as const,
  customer: entry.customerId,
  currency: entry.currency,
  amount: money(entry.amount, entry.currency),
  ending_balance: money(entry.balanceAfter, entry.currency),
  type: entry.type,
  description: entry.description || null,
  invoice: entry.invoiceId,
  created: unix(entry.createdAt),
})

export const serializeSubscription = (subscription: Subscription) => ({
  id: subscription.id,
  object: 'subscription' as const,
  livemode: subscription.livemode,
  customer: subscription.customerId,
  status: subscription.status,
  price: subscription.priceId,
  product: subscription.productId,
  quantity: subscription.quantity,
  currency: subscription.currency,
  unit_amount: money(subscription.unitAmount, subscription.currency),
  interval: subscription.interval,
  interval_count: subscription.intervalCount,
  current_period_start: unix(subscription.currentPeriodStart),
  current_period_end: unix(subscription.currentPeriodEnd),
  trial_start: unix(subscription.trialStart),
  trial_end: unix(subscription.trialEnd),
  cancel_at_period_end: subscription.cancelAtPeriodEnd,
  canceled_at: unix(subscription.canceledAt),
  cancellation_reason: subscription.cancellationReason || null,
  ended_at: unix(subscription.endedAt),
  paused_at: unix(subscription.pausedAt),
  collection_method: subscription.collectionMethod,
  grace_days: subscription.graceDays,
  latest_invoice: subscription.latestInvoiceId,
  coupon: subscription.couponId,
  metadata: subscription.metadata,
  created: unix(subscription.createdAt),
})

export const serializeRefund = (refund: Refund) => ({
  id: refund.id,
  object: 'refund' as const,
  livemode: refund.livemode,
  invoice: refund.invoiceId,
  amount: money(refund.amount, refund.currency),
  currency: refund.currency,
  asset: refund.asset,
  status: refund.status,
  reason: refund.reason,
  note: refund.note || null,
  claim_url: refund.status === 'pending_claim' ? refundClaimUrl(refund.claimToken) : null,
  destination_address: refund.destinationAddress || null,
  destination_memo: refund.destinationMemo || null,
  payout: refund.payoutId,
  claimed_at: unix(refund.claimedAt),
  expires_at: unix(refund.expiresAt),
  metadata: refund.metadata,
  created: unix(refund.createdAt),
})

export const serializePayout = (payout: Payout) => ({
  id: payout.id,
  object: 'payout' as const,
  livemode: payout.livemode,
  asset: payout.asset,
  chain: payout.chain,
  network: payout.network,
  amount: fromAtomic(atomicString(payout.amountAtomic), decimalsOf(payout.asset)),
  amount_atomic: atomicString(payout.amountAtomic),
  destination: payout.destination,
  memo: payout.memo || null,
  status: payout.status,
  source: payout.source,
  refund: payout.refundId,
  txid: payout.txid || null,
  explorer_url: payout.txid ? explorerTxUrl(payout.chain, payout.network as Network, payout.txid) || null : null,
  error: payout.error || null,
  description: payout.description || null,
  sent_at: unix(payout.sentAt),
  created: unix(payout.createdAt),
})

export const serializeWallet = (wallet: Wallet) => {
  const config = (wallet.config ?? {}) as Record<string, unknown>
  const safeConfig = Object.fromEntries(Object.entries(config).filter(([key]) => !/secret|macaroon|rune|apiKey|password|privateKey|encrypted/i.test(key)))
  return {
    id: wallet.id,
    object: 'wallet' as const,
    livemode: wallet.livemode,
    chain: wallet.chain,
    kind: wallet.kind,
    label: wallet.label || null,
    config: safeConfig,
    assets: wallet.assets,
    confirmations: wallet.confirmations,
    next_index: wallet.nextIndex,
    enabled: wallet.enabled,
    archived: Boolean(wallet.archivedAt),
    created: unix(wallet.createdAt),
  }
}

export const serializeTheme = (theme: Theme) => ({
  id: theme.id,
  object: 'theme' as const,
  name: theme.name,
  template: theme.template,
  config: theme.config,
  is_default: theme.isDefault,
  created: unix(theme.createdAt),
  updated: unix(theme.updatedAt),
})

export const serializeApiKey = (key: ApiKey) => ({
  id: key.id,
  object: 'api_key' as const,
  livemode: key.livemode,
  type: key.type,
  name: key.name || null,
  prefix: key.prefix,
  token: key.type === 'publishable' ? key.token : undefined,
  scopes: key.scopes,
  last_used_at: unix(key.lastUsedAt),
  expires_at: unix(key.expiresAt),
  revoked: Boolean(key.revokedAt),
  created: unix(key.createdAt),
})

export const serializeEvent = (event: Event) => ({
  id: event.id,
  object: 'event' as const,
  livemode: event.livemode,
  type: event.type,
  data: { object: event.data },
  created: unix(event.createdAt),
})

export const serializeWebhookEndpoint = (endpoint: WebhookEndpoint) => ({
  id: endpoint.id,
  object: 'webhook_endpoint' as const,
  livemode: endpoint.livemode,
  url: endpoint.url,
  description: endpoint.description || null,
  enabled_events: endpoint.enabledEvents,
  status: endpoint.status,
  disabled_reason: endpoint.disabledReason || null,
  failing_since: unix(endpoint.failingSince),
  metadata: endpoint.metadata,
  created: unix(endpoint.createdAt),
})

export const serializeWebhookDelivery = (delivery: WebhookDelivery & { event?: Event }) => ({
  id: delivery.id,
  object: 'webhook_delivery' as const,
  endpoint: delivery.endpointId,
  event: delivery.event ? { id: delivery.event.id, type: delivery.event.type } : { id: delivery.eventId },
  status: delivery.status,
  attempts: delivery.attempts,
  next_attempt_at: unix(delivery.nextAttemptAt),
  last_attempt_at: unix(delivery.lastAttemptAt),
  response_status: delivery.responseStatus,
  response_body: delivery.responseBody || null,
  duration_ms: delivery.durationMs,
  error: delivery.error || null,
  created: unix(delivery.createdAt),
})
