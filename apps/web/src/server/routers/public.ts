import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import * as core from '@zpay/core'
import { db } from '@zpay/db'
import { publicProcedure, router } from '../trpc'

type Store = Awaited<ReturnType<typeof db.store.findUniqueOrThrow>>

const publicStore = (store: Store) => ({
  id: store.id,
  name: store.name,
  logoUrl: store.logoUrl,
  iconUrl: store.iconUrl,
  brandColor: store.brandColor,
  supportEmail: store.supportEmail,
  supportUrl: store.supportUrl,
  websiteUrl: store.websiteUrl,
  termsUrl: store.termsUrl,
  privacyUrl: store.privacyUrl,
})

export const publicAssets = (assets: core.PaymentAsset[]) =>
  assets.map(entry => ({
    code: entry.asset.code,
    symbol: entry.asset.symbol,
    name: entry.asset.name,
    chain: entry.asset.chain,
    chainName: entry.chainName,
    network: entry.network,
    decimals: entry.asset.decimals,
    color: entry.asset.color,
    native: entry.asset.native,
    walletKind: entry.walletKind,
    family: core.getChain(entry.asset.chain).family,
    evmChainId: core.getChain(entry.asset.chain).networks[entry.network].evmChainId ?? null,
    contract: core.assetContract(entry.asset, entry.network) ?? null,
  }))

const publicInvoice = (invoice: Awaited<ReturnType<typeof core.getInvoice>>) => {
  const serialized = core.serializeInvoice(invoice)
  return {
    ...serialized,
    metadata: undefined,
    payment_options: invoice.options.filter(option => option.active).map(core.serializePaymentOption),
    payments: invoice.payments.filter(payment => payment.status !== 'failed').map(payment => core.serializePayment(payment, invoice.currency)),
  }
}

const loadInvoiceView = async (id: string) => {
  const invoice = await db.invoice.findUnique({ where: { id } })
  if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: 'Payment not found' })
  const ctx = { storeId: invoice.storeId, livemode: invoice.livemode }
  const [full, store, theme, assets, settings] = await Promise.all([
    core.getInvoice(ctx, id),
    db.store.findUniqueOrThrow({ where: { id: invoice.storeId } }),
    core.resolveTheme(invoice.storeId, invoice.themeId),
    core.availablePaymentAssets(invoice.storeId, invoice.livemode, invoice.allowedAssets),
    core.loadStoreSettings(db, invoice.storeId),
  ])
  return { full, store, theme, assets, settings }
}

const sessionView = async (id: string) => {
  const view = await core.getPublicCheckout(id)
  const link = view.session.paymentLinkId ? await db.paymentLink.findUnique({ where: { id: view.session.paymentLinkId } }) : null
  const promo = view.session.promotionCodeId ? await db.promotionCode.findUnique({ where: { id: view.session.promotionCodeId } }) : null
  return {
    kind: 'session' as const,
    livemode: view.session.livemode,
    store: publicStore(view.store),
    theme: view.theme,
    assets: publicAssets(view.assets),
    settings: { showPoweredBy: view.settings.showPoweredBy, requireEmail: view.settings.requireEmail, rateLockMinutes: view.settings.rateLockMinutes },
    session: {
      ...core.serializeCheckoutSession(view.session),
      metadata: undefined,
      collect: view.session.collect,
      promotion_code: promo?.code ?? null,
      after_completion: (link?.afterCompletion as { type: string; url?: string; message?: string } | undefined) ?? { type: view.session.successUrl ? 'redirect' : 'hosted' },
    },
    invoice: view.invoice ? publicInvoice(view.invoice) : null,
  }
}

export const publicRouter = router({
  session: publicProcedure.input(z.object({ id: z.string() })).query(({ input }) => sessionView(input.id)),

  updateSession: publicProcedure
    .input(
      z.object({
        id: z.string(),
        email: z.string().max(200).optional(),
        name: z.string().max(120).optional(),
        phone: z.string().max(40).optional(),
        address: z.record(z.string(), z.string()).nullable().optional(),
        customFields: z.record(z.string(), z.string()).optional(),
        quantities: z.record(z.string(), z.number().int()).optional(),
        customAmounts: z.record(z.string(), z.string()).optional(),
        promotionCode: z.string().max(40).nullable().optional(),
      }),
    )
    .mutation(async ({ input: { id, ...patch } }) => {
      await core.updatePublicCheckout(id, patch)
      return sessionView(id)
    }),

  confirmSession: publicProcedure.input(z.object({ id: z.string(), asset: z.string().optional(), termsAccepted: z.boolean().optional() })).mutation(async ({ input }) => {
    await core.confirmPublicCheckout(input.id, { asset: input.asset, termsAccepted: input.termsAccepted })
    return sessionView(input.id)
  }),

  invoice: publicProcedure.input(z.object({ id: z.string() })).query(async ({ input }) => {
    const { full, store, theme, assets, settings } = await loadInvoiceView(input.id)
    return {
      kind: 'invoice' as const,
      livemode: full.livemode,
      store: publicStore(store),
      theme,
      assets: publicAssets(assets),
      settings: { showPoweredBy: settings.showPoweredBy, requireEmail: settings.requireEmail, rateLockMinutes: settings.rateLockMinutes },
      invoice: publicInvoice(full),
    }
  }),

  /** Picks (or refreshes) the crypto quote of an invoice. */
  quote: publicProcedure.input(z.object({ invoiceId: z.string(), asset: z.string() })).mutation(async ({ input }) => {
    const invoice = await db.invoice.findUnique({ where: { id: input.invoiceId } })
    if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: 'Payment not found' })
    return core.serializePaymentOption(await core.quoteInvoice(invoice.storeId, invoice.livemode, invoice.id, input.asset))
  }),

  /** Test mode only: lets merchants try the full flow from the hosted page. */
  simulate: publicProcedure.input(z.object({ invoiceId: z.string(), mode: z.enum(['exact', 'partial', 'over']).optional() })).mutation(async ({ input }) => {
    const invoice = await db.invoice.findUnique({ where: { id: input.invoiceId } })
    if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: 'Payment not found' })
    if (invoice.livemode) throw new TRPCError({ code: 'FORBIDDEN', message: 'Simulation is only available in test mode' })
    const active = await db.paymentOption.findFirst({ where: { invoiceId: invoice.id, active: true }, orderBy: { createdAt: 'desc' } })
    await core.simulatePayment(core.publicCtx(invoice.storeId, false), invoice.id, { asset: active?.asset, mode: input.mode ?? 'exact' })
    return { ok: true }
  }),

  networkFee: publicProcedure.input(z.object({ chain: z.string(), network: z.enum(['mainnet', 'testnet']) })).query(async ({ input }) => {
    const scanner = core.getScanner(input.chain, input.network, await core.getEndpointOverrides())
    return (await scanner?.feeEstimate?.().catch(() => null)) ?? null
  }),

  // ── Customer portal ──
  portal: publicProcedure.input(z.object({ token: z.string() })).query(async ({ input }) => {
    const session = await core.getPortalSession(input.token)
    const ctx = { storeId: session.storeId, livemode: session.livemode }
    const [store, customer, subscriptions, invoices] = await Promise.all([
      db.store.findUniqueOrThrow({ where: { id: session.storeId } }),
      db.customer.findUniqueOrThrow({ where: { id: session.customerId }, include: { balances: true, transactions: { orderBy: { createdAt: 'desc' }, take: 20 } } }),
      db.subscription.findMany({ where: { customerId: session.customerId }, orderBy: { createdAt: 'desc' } }),
      db.invoice.findMany({ where: { customerId: session.customerId, ...ctx }, orderBy: { createdAt: 'desc' }, take: 30 }),
    ])
    const products = await db.product.findMany({ where: { id: { in: subscriptions.map(entry => entry.productId) } }, select: { id: true, name: true } })
    return {
      store: publicStore(store),
      livemode: session.livemode,
      returnUrl: session.returnUrl,
      customer: core.serializeCustomer(customer),
      transactions: customer.transactions.map(core.serializeBalanceTransaction),
      subscriptions: subscriptions.map(entry => ({ ...core.serializeSubscription(entry), product_name: products.find(product => product.id === entry.productId)?.name ?? 'Subscription' })),
      invoices: invoices.map(invoice => ({ ...core.serializeInvoice(invoice), metadata: undefined })),
    }
  }),
  portalCancel: publicProcedure.input(z.object({ token: z.string(), subscriptionId: z.string() })).mutation(async ({ input }) => {
    const session = await core.getPortalSession(input.token)
    const subscription = await db.subscription.findFirst({ where: { id: input.subscriptionId, customerId: session.customerId } })
    if (!subscription) throw new TRPCError({ code: 'NOT_FOUND', message: 'Subscription not found' })
    await core.cancelSubscription(core.publicCtx(session.storeId, session.livemode), subscription.id, { atPeriodEnd: true, reason: 'customer_portal' })
    return { ok: true }
  }),
  portalResume: publicProcedure.input(z.object({ token: z.string(), subscriptionId: z.string() })).mutation(async ({ input }) => {
    const session = await core.getPortalSession(input.token)
    const subscription = await db.subscription.findFirst({ where: { id: input.subscriptionId, customerId: session.customerId } })
    if (!subscription) throw new TRPCError({ code: 'NOT_FOUND', message: 'Subscription not found' })
    await core.resumeSubscription(core.publicCtx(session.storeId, session.livemode), subscription.id)
    return { ok: true }
  }),
  portalTopUp: publicProcedure.input(z.object({ token: z.string(), amount: z.string(), currency: z.string().length(3) })).mutation(async ({ input }) => {
    const session = await core.getPortalSession(input.token)
    // After paying, the customer comes back to this portal to see the new balance.
    const invoice = await core.createTopUpInvoice({ storeId: session.storeId, livemode: session.livemode }, session.customerId, input.amount, input.currency.toUpperCase(), core.portalLink(input.token))
    return { invoiceId: invoice.id }
  }),

  // ── Refund claim ──
  refund: publicProcedure.input(z.object({ token: z.string() })).query(async ({ input }) => {
    const { refund, store, invoice, assets } = await core.getRefundByToken(input.token)
    const network = core.networkFor(refund.livemode)
    const payout = refund.payoutId ? await db.payout.findUnique({ where: { id: refund.payoutId } }) : null
    return {
      payout: payout ? { amount: core.serializePayout(payout).amount, txid: payout.txid || null, explorer_url: core.serializePayout(payout).explorer_url } : null,
      store: publicStore(store),
      livemode: refund.livemode,
      refund: { ...core.serializeRefund(refund), claim_url: null, metadata: undefined },
      invoice: { number: invoice.number, amount: core.money(invoice.amount, invoice.currency), currency: invoice.currency, created: core.unix(invoice.createdAt) },
      assets: assets
        .map(code => core.findAsset(code))
        .filter(Boolean)
        .map(asset => ({ code: asset!.code, symbol: asset!.symbol, name: asset!.name, chain: asset!.chain, chainName: core.getChain(asset!.chain).name, family: core.getChain(asset!.chain).family, color: asset!.color, network })),
    }
  }),
  claimRefund: publicProcedure.input(z.object({ token: z.string(), asset: z.string(), address: z.string().max(200), memo: z.string().max(100).optional() })).mutation(async ({ input }) => {
    const refund = await core.claimRefund(input.token, input)
    return core.serializeRefund(refund)
  }),
})
