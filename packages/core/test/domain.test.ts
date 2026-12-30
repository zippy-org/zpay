import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'
import { describe, expect, it, beforeAll } from 'vitest'
import { db } from '@zpay/db'
import {
  addInterval,
  adjustCustomerBalance,
  approvePayout,
  authenticateApiKey,
  claimRefund,
  computeInvoiceState,
  confirmPublicCheckout,
  confirmSimulatedPayments,
  createApiKey,
  createCheckoutSession,
  createCoupon,
  createCustomer,
  createInvoice,
  requestPasswordReset,
  resetPassword,
  sha256Hex,
  sendInvoiceEmail,
  cancelInvoice,
  createPaymentLink,
  createProduct,
  createPromotionCode,
  createRefund,
  createSubscription,
  createWallet,
  Decimal,
  findIdempotentResponse,
  getBalance,
  getInvoice,
  getPublicCheckout,
  getRefundByToken,
  inviteMember,
  login,
  markPayoutSent,
  openPaymentLink,
  processInvoiceDeadlines,
  processSubscriptions,
  quoteInvoice,
  recomputeInvoice,
  requestHash,
  simulatePayment,
  storeIdempotentResponse,
  updatePublicCheckout,
  updateStoreSettings,
  verifySecondFactor,
  startTotpSetup,
  confirmTotpSetup,
  register,
  setServerSetting,
  ZPayError,
  type Ctx,
} from '../src'
import { authenticator } from 'otplib'
import { seedRates, setupStore } from './fixtures'

const root = HDKey.fromMasterSeed(mnemonicToSeedSync('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'))
const tronXpub = root.derive("m/44'/195'/0'").publicExtendedKey
const btcVpub = root.derive("m/84'/1'/0'").publicExtendedKey

const tronWallet = (ctx: Ctx) => createWallet(ctx, { chain: 'tron', kind: 'xpub', xpub: tronXpub })

beforeAll(async () => {
  await seedRates()
  await setServerSetting('registration', { open: true })
})

describe('invoice state machine (pure)', () => {
  const base = {
    status: 'open' as const,
    exception: 'none' as const,
    amountDue: new Decimal(100),
    currency: 'USD',
    toleranceBps: 50,
    now: new Date('2026-01-01T00:10:00Z'),
    expiresAt: new Date('2026-01-01T01:00:00Z'),
    monitoringUntil: new Date('2026-01-02T01:00:00Z'),
    paidAt: null,
  }
  const pay = (...items: Array<[number, string]>) => items.map(([amount, status]) => ({ amountFiat: new Decimal(amount), status }))

  it('open → underpaid → processing → paid', () => {
    expect(computeInvoiceState({ ...base, payments: pay([40, 'pending']) })).toMatchObject({ status: 'open', exception: 'underpaid' })
    expect(computeInvoiceState({ ...base, payments: pay([40, 'confirmed'], [60, 'pending']) })).toMatchObject({ status: 'processing', exception: 'none' })
    expect(computeInvoiceState({ ...base, payments: pay([40, 'confirmed'], [60, 'confirmed']) })).toMatchObject({ status: 'paid', exception: 'none' })
  })

  it('accepts underpayment within tolerance', () => {
    expect(computeInvoiceState({ ...base, payments: pay([99.6, 'confirmed']) }).status).toBe('paid')
    expect(computeInvoiceState({ ...base, payments: pay([99.4, 'confirmed']) }).status).toBe('open')
  })

  it('flags overpayment and late payment', () => {
    expect(computeInvoiceState({ ...base, payments: pay([130, 'confirmed']) })).toMatchObject({ status: 'paid', exception: 'overpaid' })
    const late = { ...base, status: 'expired' as const, now: new Date('2026-01-01T05:00:00Z') }
    expect(computeInvoiceState({ ...late, payments: pay([100, 'confirmed']) })).toMatchObject({ status: 'paid', exception: 'paid_late' })
  })

  it('expires, ignores failed payments and invalidates never-confirmed ones', () => {
    const after = { ...base, now: new Date('2026-01-01T02:00:00Z') }
    expect(computeInvoiceState({ ...after, payments: [] })).toMatchObject({ status: 'expired', exception: 'none' })
    expect(computeInvoiceState({ ...after, payments: pay([30, 'confirmed']) })).toMatchObject({ status: 'expired', exception: 'underpaid' })
    expect(computeInvoiceState({ ...base, payments: pay([100, 'reorged']) })).toMatchObject({ status: 'open', exception: 'none' })
    const tooLate = { ...base, status: 'processing' as const, now: new Date('2026-01-03T00:00:00Z') }
    expect(computeInvoiceState({ ...tooLate, payments: pay([100, 'pending']) }).status).toBe('invalid')
  })

  it('a deep reorg after settlement invalidates the invoice', () => {
    expect(computeInvoiceState({ ...base, status: 'paid', paidAt: base.now, payments: pay([100, 'reorged']) }).status).toBe('invalid')
  })
})

describe('invoices with the test-mode simulator', () => {
  it('xpub Tron wallet: unique derived address per invoice, quote, simulate, webhook-ready events', async () => {
    const { test: ctx } = await setupStore()
    await tronWallet(ctx)
    const first = await createInvoice(ctx, { amount: '49.90', currency: 'USD' })
    const second = await createInvoice(ctx, { amount: '10', currency: 'USD' })
    const [a, b] = await Promise.all([quoteInvoice(ctx.storeId, false, first.id, 'USDT_TRON'), quoteInvoice(ctx.storeId, false, second.id, 'USDT_TRON')])
    expect(a.address).not.toBe(b.address)
    expect(a.address).toMatch(/^T/)
    expect(a.amountAtomic.toString()).toBe('49900000')
    // TRX on the same invoice reuses the same deposit address
    const trx = await quoteInvoice(ctx.storeId, false, first.id, 'TRX')
    expect(trx.address).toBe(a.address)

    await simulatePayment(ctx, first.id, { asset: 'USDT_TRON', mode: 'partial' })
    expect((await getInvoice(ctx, first.id)).exception).toBe('underpaid')
    // a funded deposit address is marked used, so it is never recycled
    expect((await db.derivedAddress.findFirstOrThrow({ where: { invoiceId: first.id } })).status).toBe('used')
    // second half confirmed, first half still pending → processing
    await simulatePayment(ctx, first.id, { asset: 'USDT_TRON', mode: 'partial', confirm: true })
    let invoice = await getInvoice(ctx, first.id)
    expect(invoice.status).toBe('processing')
    await confirmSimulatedPayments({ invoiceId: first.id })
    invoice = await getInvoice(ctx, first.id)
    expect(invoice.status).toBe('paid')
    const events = await db.event.findMany({ where: { storeId: ctx.storeId, objectId: first.id }, select: { type: true } })
    expect(events.map(event => event.type)).toEqual(expect.arrayContaining(['invoice.created', 'invoice.underpaid', 'invoice.processing', 'invoice.paid']))
  })

  it('emails a payment request with the hosted link, only while the invoice is open', async () => {
    const { test: ctx } = await setupStore()
    const invoice = await createInvoice(ctx, { amount: '120', currency: 'EUR', description: 'Logo design' })
    await expect(sendInvoiceEmail(ctx, invoice.id)).rejects.toThrow(/customer email/)
    await sendInvoiceEmail(ctx, invoice.id, 'Client@Example.com')
    expect((await getInvoice(ctx, invoice.id)).customerEmail).toBe('client@example.com')
    const queued = await db.outboxMessage.findFirst({ where: { kind: 'email', payload: { path: ['to'], equals: 'client@example.com' } }, orderBy: { createdAt: 'desc' } })
    expect(JSON.stringify(queued?.payload)).toContain(`/pay/${invoice.id}`)
    await cancelInvoice(ctx, invoice.id)
    await expect(sendInvoiceEmail(ctx, invoice.id)).rejects.toThrow(/Only open invoices/)
  })

  it('refuses simulation in live mode and quotes for disabled assets', async () => {
    const { live, test } = await setupStore()
    await tronWallet(test)
    const invoice = await createInvoice(test, { amount: '5', currency: 'USD', allowedAssets: ['USDT_TRON'] })
    await expect(quoteInvoice(test.storeId, false, invoice.id, 'TRX')).rejects.toThrow(/not accepted/)
    const liveInvoice = await createInvoice(live, { amount: '5', currency: 'USD' })
    await expect(simulatePayment(live, liveInvoice.id)).rejects.toThrow(/test mode/)
  })

  it('overpayment is credited to the customer balance', async () => {
    const { test: ctx } = await setupStore()
    await tronWallet(ctx)
    const customer = await createCustomer(ctx, { email: 'over@example.com' })
    const invoice = await createInvoice(ctx, { amount: '100', currency: 'USD', customerId: customer.id })
    await simulatePayment(ctx, invoice.id, { asset: 'USDT_TRON', mode: 'over', confirm: true })
    const paid = await getInvoice(ctx, invoice.id)
    expect(paid).toMatchObject({ status: 'paid', exception: 'overpaid' })
    expect((await getBalance(db, customer.id, 'USD')).toFixed(2)).toBe('20.00')
    // recomputing again does not credit twice
    await db.$transaction(tx => recomputeInvoice(tx, invoice.id))
    expect((await getBalance(db, customer.id, 'USD')).toFixed(2)).toBe('20.00')
  })

  it('expiry, then a late payment during monitoring', async () => {
    const { test: ctx } = await setupStore()
    await tronWallet(ctx)
    const invoice = await createInvoice(ctx, { amount: '12', currency: 'USD', expiresInMinutes: 5 })
    await quoteInvoice(ctx.storeId, false, invoice.id, 'USDT_TRON')
    await processInvoiceDeadlines(new Date(Date.now() + 10 * 60_000))
    expect((await getInvoice(ctx, invoice.id)).status).toBe('expired')
    await expect(quoteInvoice(ctx.storeId, false, invoice.id, 'USDT_TRON')).rejects.toThrow(/expired/)
    // a payment to the already-quoted address still lands within the monitoring window
    const option = (await getInvoice(ctx, invoice.id)).options[0]!
    await db.payment.create({
      data: { id: `pay_late_${Date.now()}`, storeId: ctx.storeId, livemode: false, invoiceId: invoice.id, paymentOptionId: option.id, asset: 'USDT_TRON', chain: 'tron', network: 'testnet', txid: `late${Date.now()}`, toAddress: option.address, amountAtomic: option.amountAtomic, amountFiat: option.amountFiat, rate: option.rate, confirmations: 20, requiredConfirmations: 1, status: 'confirmed' },
    })
    await db.$transaction(tx => recomputeInvoice(tx, invoice.id, new Date(Date.now() + 10 * 60_000)))
    expect(await getInvoice(ctx, invoice.id)).toMatchObject({ status: 'paid', exception: 'paid_late' })
  })

  it('customer balance pays an invoice entirely', async () => {
    const { test: ctx } = await setupStore()
    const customer = await createCustomer(ctx, { email: 'prepaid@example.com' })
    await adjustCustomerBalance(ctx, customer.id, { currency: 'USD', amount: '50' })
    const invoice = await createInvoice(ctx, { amount: '30', currency: 'USD', customerId: customer.id, applyCustomerBalance: true })
    expect(invoice.status).toBe('paid')
    expect((await getBalance(db, customer.id, 'USD')).toFixed(2)).toBe('20.00')
    await expect(adjustCustomerBalance(ctx, customer.id, { currency: 'USD', amount: '-25' })).rejects.toThrow(/insufficient/)
  })

  it('BTC xpub test wallet derives testnet addresses', async () => {
    const { test: ctx } = await setupStore()
    const wallet = await createWallet(ctx, { chain: 'bitcoin', kind: 'xpub', xpub: btcVpub, scriptType: 'p2wpkh' })
    const invoice = await createInvoice(ctx, { amount: '100', currency: 'USD' })
    const option = await quoteInvoice(ctx.storeId, false, invoice.id, 'BTC')
    expect(option.address).toBe('tb1q6rz28mcfaxtmd6v789l9rrlrusdprr9pqcpvkl')
    expect(option.paymentUri).toMatch(/^bitcoin:tb1q.+\?amount=0\.001/)
    expect(wallet.nextIndex).toBe(0)
  })
})

describe('catalog, checkout sessions, payment links & promotion codes', () => {
  it('payment link → session → promo code → confirm → paid → session complete', async () => {
    const { test: ctx } = await setupStore()
    await tronWallet(ctx)
    const product = await createProduct(ctx, { name: 'Pro kit', description: 'Everything', price: { currency: 'USD', unitAmount: '40' } })
    const price = product.prices[0]!
    const coupon = await createCoupon(ctx, { name: 'Launch', percentOff: 25 })
    await createPromotionCode(ctx, { couponId: coupon.id, code: 'launch25' })
    const link = await createPaymentLink(ctx, { lineItems: [{ price: price.id, quantity: 1, adjustableQuantity: { enabled: true, maximum: 5 } }], allowPromotionCodes: true, collect: { name: true } })
    const session = await openPaymentLink(link.slug)
    expect(session.amountTotal.toString()).toBe('40')
    const lineId = (session.lineItems as Array<{ id: string }>)[0]!.id
    await updatePublicCheckout(session.id, { quantities: { [lineId]: 2 }, promotionCode: 'LAUNCH25', email: 'Buyer@Example.com' })
    await expect(confirmPublicCheckout(session.id, { asset: 'USDT_TRON' })).rejects.toThrow(/name/)
    await updatePublicCheckout(session.id, { name: 'Ada Lovelace' })
    const { invoice, option } = await confirmPublicCheckout(session.id, { asset: 'USDT_TRON' })
    expect(invoice!.amount.toString()).toBe('60')
    expect(option!.amountAtomic.toString()).toBe('60000000')
    await simulatePayment(ctx, invoice!.id, { confirm: true })
    await confirmSimulatedPayments({ invoiceId: invoice!.id })
    const view = await getPublicCheckout(session.id)
    expect(view.session.status).toBe('complete')
    expect(view.invoice?.status).toBe('paid')
    const updatedLink = await db.paymentLink.findUniqueOrThrow({ where: { id: link.id } })
    expect(updatedLink.timesRedeemed).toBe(1)
    expect((await db.promotionCode.findFirstOrThrow({ where: { couponId: coupon.id } })).timesRedeemed).toBe(1)
    const customer = await db.customer.findFirstOrThrow({ where: { storeId: ctx.storeId, email: 'buyer@example.com' } })
    expect(customer.name).toBe('Ada Lovelace')
  })

  it('rejects mixed currencies and invalid codes', async () => {
    const { test: ctx } = await setupStore()
    const usd = await createProduct(ctx, { name: 'A', price: { currency: 'USD', unitAmount: '10' } })
    const eur = await createProduct(ctx, { name: 'B', price: { currency: 'EUR', unitAmount: '10' } })
    await expect(createCheckoutSession(ctx, { lineItems: [{ price: usd.prices[0]!.id }, { price: eur.prices[0]!.id }] })).rejects.toThrow(/same currency/)
    const session = await createCheckoutSession(ctx, { lineItems: [{ price: usd.prices[0]!.id }], allowPromotionCodes: true })
    await expect(updatePublicCheckout(session.id, { promotionCode: 'NOPE' })).rejects.toThrow(/invalid or expired/)
  })
})

describe('subscriptions', () => {
  it('first invoice activates, prepaid balance renews automatically, unpaid renewal goes past due then cancels', async () => {
    const { test: ctx } = await setupStore()
    await tronWallet(ctx)
    await updateStoreSettings(ctx, { renewalLeadDays: 3, subscriptionGraceDays: 2 })
    const product = await createProduct(ctx, { name: 'Pro plan', price: { currency: 'USD', unitAmount: '19', type: 'recurring', interval: 'month' } })
    const customer = await createCustomer(ctx, { email: 'subscriber@example.com' })
    const subscription = await createSubscription(ctx, { customerId: customer.id, priceId: product.prices[0]!.id })
    expect(subscription.status).toBe('incomplete')
    await simulatePayment(ctx, subscription.latestInvoiceId!, { confirm: true })
    await confirmSimulatedPayments({ invoiceId: subscription.latestInvoiceId! })
    let current = await db.subscription.findUniqueOrThrow({ where: { id: subscription.id } })
    expect(current.status).toBe('active')
    const firstEnd = current.currentPeriodEnd

    // prepaid balance: the renewal is charged without any customer action
    await adjustCustomerBalance(ctx, customer.id, { currency: 'USD', amount: '50' })
    await processSubscriptions(new Date(firstEnd.getTime() - 2 * 86_400_000))
    current = await db.subscription.findUniqueOrThrow({ where: { id: subscription.id } })
    expect(current.status).toBe('active')
    expect(current.currentPeriodEnd.getTime()).toBe(addInterval(firstEnd, 'month').getTime())
    expect((await getBalance(db, customer.id, 'USD')).toFixed(2)).toBe('31.00')

    // empty the balance: next renewal is invoiced, then past due, then canceled
    await adjustCustomerBalance(ctx, customer.id, { currency: 'USD', amount: '-31' })
    const secondEnd = current.currentPeriodEnd
    await processSubscriptions(new Date(secondEnd.getTime() - 2 * 86_400_000))
    current = await db.subscription.findUniqueOrThrow({ where: { id: subscription.id } })
    const renewal = await db.invoice.findUniqueOrThrow({ where: { id: current.latestInvoiceId! } })
    expect(renewal).toMatchObject({ status: 'open', billingReason: 'subscription_cycle' })
    await processSubscriptions(new Date(secondEnd.getTime() + 60_000))
    expect((await db.subscription.findUniqueOrThrow({ where: { id: subscription.id } })).status).toBe('past_due')
    await processSubscriptions(new Date(secondEnd.getTime() + 3 * 86_400_000))
    current = await db.subscription.findUniqueOrThrow({ where: { id: subscription.id } })
    expect(current).toMatchObject({ status: 'canceled', cancellationReason: 'payment_failed' })
  })

  it('subscription checkout with a free trial completes without payment', async () => {
    const { test: ctx } = await setupStore()
    await tronWallet(ctx)
    const product = await createProduct(ctx, { name: 'Trial plan', price: { currency: 'USD', unitAmount: '9', type: 'recurring', interval: 'month', trialDays: 14 } })
    const session = await createCheckoutSession(ctx, { lineItems: [{ price: product.prices[0]!.id }], customerEmail: 'trial@example.com' })
    expect(session.mode).toBe('subscription')
    const result = await confirmPublicCheckout(session.id, {})
    expect(result.session.status).toBe('complete')
    const subscription = await db.subscription.findUniqueOrThrow({ where: { id: result.session.subscriptionId! } })
    expect(subscription.status).toBe('trialing')
  })

  it('months clamp to the end of shorter months', () => {
    expect(addInterval(new Date('2026-01-31T00:00:00Z'), 'month').toISOString()).toBe('2026-02-28T00:00:00.000Z')
    expect(addInterval(new Date('2026-01-15T00:00:00Z'), 'year').toISOString()).toBe('2027-01-15T00:00:00.000Z')
  })
})

describe('refunds & payouts', () => {
  it('claim link → address → payout → sent', async () => {
    const { test: ctx } = await setupStore()
    await tronWallet(ctx)
    const invoice = await createInvoice(ctx, { amount: '30', currency: 'USD', customerEmail: 'refund@example.com' })
    await simulatePayment(ctx, invoice.id, { asset: 'USDT_TRON', confirm: true })
    await confirmSimulatedPayments({ invoiceId: invoice.id })
    await expect(createRefund(ctx, { invoiceId: invoice.id, amount: '31' })).rejects.toThrow(/At most/)
    const refund = await createRefund(ctx, { invoiceId: invoice.id, amount: '10' })
    expect(refund.status).toBe('pending_claim')
    expect(refund.asset).toBe('USDT_TRON')
    const view = await getRefundByToken(refund.claimToken)
    expect(view.assets).toContain('USDT_TRON')
    await expect(claimRefund(refund.claimToken, { asset: 'USDT_TRON', address: 'not-an-address' })).rejects.toThrow(/valid/)
    const claimed = await claimRefund(refund.claimToken, { asset: 'USDT_TRON', address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' })
    expect(claimed.status).toBe('claimed')
    const payout = await db.payout.findUniqueOrThrow({ where: { id: claimed.payoutId! } })
    expect(payout.amountAtomic.toString()).toBe('10000000')
    await approvePayout(ctx, payout.id)
    await markPayoutSent(ctx, payout.id, 'a'.repeat(64))
    expect((await db.refund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe('sent')
  })
})

describe('auth, team & API keys', () => {
  it('2FA login flow with recovery code', async () => {
    const email = `twofa-${Date.now()}@example.com`
    const user = await register({ email, password: 'a very long password' })
    const { secret } = await startTotpSetup(user.id)
    const { recoveryCodes } = await confirmTotpSetup(user.id, authenticator.generate(secret))
    const session = await login({ email, password: 'a very long password' })
    expect(session.twoFactorRequired).toBe(true)
    await expect(verifySecondFactor(session.token, '000000')).rejects.toThrow()
    await verifySecondFactor(session.token, recoveryCodes[0]!)
    const again = await login({ email, password: 'a very long password' })
    await expect(verifySecondFactor(again.token, recoveryCodes[0]!)).rejects.toThrow() // single use
    await expect(login({ email, password: 'wrong password!!' })).rejects.toBeInstanceOf(ZPayError)
  })

  it('password reset: emailed single-use link, sessions revoked, no account enumeration', async () => {
    const email = `reset-${Date.now()}@example.com`
    await register({ email, password: 'original password 1' })
    const old = await login({ email, password: 'original password 1' })
    await requestPasswordReset('unknown-' + email) // silently ignored
    await requestPasswordReset(email.toUpperCase())
    const mail = await db.outboxMessage.findFirst({ where: { kind: 'email', payload: { path: ['to'], equals: email } }, orderBy: { createdAt: 'desc' } })
    const token = JSON.stringify(mail?.payload).match(/reset-password\/([A-Za-z0-9_-]+)/)?.[1]
    expect(token).toBeTruthy()
    await resetPassword(token!, 'brand new password 2')
    await expect(resetPassword(token!, 'another password 33')).rejects.toThrow(/invalid or expired/)
    expect(await db.session.findUnique({ where: { id: sha256Hex(old.token) } })).toBeNull()
    await expect(login({ email, password: 'original password 1' })).rejects.toBeInstanceOf(ZPayError)
    expect((await login({ email, password: 'brand new password 2' })).token).toBeTruthy()
  })

  it('locks out after repeated failures', async () => {
    const email = `brute-${Date.now()}@example.com`
    await register({ email, password: 'a very long password' })
    for (let attempt = 0; attempt < 8; attempt++) await login({ email, password: 'nope nope nope' }).catch(() => undefined)
    await expect(login({ email, password: 'a very long password' })).rejects.toThrow(/Too many/)
  })

  it('analysts cannot write; invitations require team permission', async () => {
    const { store, user } = await setupStore()
    const analyst: Ctx = { storeId: store.id, livemode: false, actor: { type: 'user', userId: user.id, role: 'analyst' } }
    await expect(createInvoice(analyst, { amount: '1' })).rejects.toThrow(/permission/)
    await expect(inviteMember(analyst, { email: 'x@example.com', role: 'admin' })).rejects.toThrow(/permission/)
  })

  it('API keys authenticate to the right store & mode; idempotency replays responses', async () => {
    const { test: ctx } = await setupStore()
    const { token, key } = await createApiKey(ctx, { type: 'secret', name: 'backend' })
    expect(token).toMatch(/^sk_test_/)
    const auth = await authenticateApiKey(token)
    expect(auth.ctx).toMatchObject({ storeId: ctx.storeId, livemode: false })
    await expect(authenticateApiKey(token.replace(/.$/, 'x'))).rejects.toThrow(/Invalid API key/)
    const hash = requestHash('POST', '/v1/invoices', '{"amount":"1"}')
    await storeIdempotentResponse(key.id, 'abc', hash, 200, { id: 'inv_1' })
    expect(await findIdempotentResponse(key.id, 'abc', hash)).toEqual({ status: 200, body: { id: 'inv_1' } })
    await expect(findIdempotentResponse(key.id, 'abc', requestHash('POST', '/v1/invoices', '{"amount":"2"}'))).rejects.toThrow(/different parameters/)
    const restricted = await createApiKey(ctx, { type: 'restricted', scopes: ['payments:read'] })
    const readOnly = await authenticateApiKey(restricted.token)
    await expect(createInvoice(readOnly.ctx, { amount: '1' })).rejects.toThrow(/permission/)
  })
})
