import { db, type Invoice, type PaymentOption, type Prisma } from '@zpay/db'
import { findAsset, getChain, type AssetDef, type Network } from '../assets'
import type { ChainScanner, DetectedTransfer, ScanResult, WatchTarget } from '../chains/types'
import { invalid, notFound } from '../lib/errors'
import { newId, randomBase62 } from '../lib/ids'
import { Decimal, dec, fromAtomic } from '../lib/money'
import { ORDER_NEWEST, paginate, type PageParams } from '../lib/pagination'
import type { Ctx } from './context'
import { emitEvent } from './events'
import { requirePermission } from './guard'
import { availablePaymentAssets, confirmationsFor, getInvoice, quoteInvoice, recomputeInvoice } from './invoices'
import { serializePayment } from './serialize'
import { customAssets } from './wallets'

export type WatchedOption = PaymentOption & { invoice: Pick<Invoice, 'id' | 'storeId' | 'livemode' | 'status' | 'confirmationsOverride' | 'createdAt'> }

export type WatchGroup = {
  key: string
  chain: string
  network: Network
  /** set for node-based chains (Lightning, Monero): one scanner per wallet */
  walletId?: string
  options: WatchedOption[]
  targets: WatchTarget[]
}

const NODE_FAMILIES = new Set(['lightning', 'monero'])

/**
 * Everything the scanners must watch now: active quotes of invoices still inside their
 * monitoring window, plus any quote with an unconfirmed payment.
 */
export const buildWatchList = async (now = new Date()): Promise<WatchGroup[]> => {
  const options = await db.paymentOption.findMany({
    where: {
      OR: [
        { active: true, invoice: { status: { in: ['open', 'processing', 'expired', 'paid', 'canceled'] }, monitoringUntil: { gt: now } } },
        { invoice: { payments: { some: { status: 'pending' } } } },
      ],
    },
    include: { invoice: { select: { id: true, storeId: true, livemode: true, status: true, confirmationsOverride: true, createdAt: true } } },
    orderBy: { createdAt: 'asc' },
  })
  const customByStore = new Map<string, AssetDef[]>()
  const groups = new Map<string, WatchGroup>()
  // one target per (chain, network, address, memo, asset): the most recent quote wins
  const latest = new Map<string, WatchedOption>()
  for (const option of options) latest.set(`${option.chain}|${option.network}|${option.address}|${option.memo}|${option.asset}`, option)
  for (const option of latest.values()) {
    const storeKey = `${option.invoice.storeId}:${option.invoice.livemode}`
    if (!customByStore.has(storeKey)) customByStore.set(storeKey, await customAssets(option.invoice.storeId, option.invoice.livemode))
    const asset = findAsset(option.asset, customByStore.get(storeKey))
    if (!asset) continue
    const nodeBased = NODE_FAMILIES.has(getChain(option.chain).family)
    const key = nodeBased ? `wallet:${option.walletId}` : `${option.chain}:${option.network}`
    const group = groups.get(key) ?? { key, chain: option.chain, network: option.network as Network, walletId: nodeBased ? (option.walletId ?? undefined) : undefined, options: [], targets: [] }
    group.options.push(option)
    group.targets.push({
      optionId: option.id,
      asset,
      address: option.address,
      memo: option.memo,
      createdAt: option.invoice.createdAt,
      baselineAtomic: BigInt(dec(option.baselineAtomic).toFixed(0)),
      extra: option.extra as Record<string, unknown>,
    })
    groups.set(key, group)
  }
  return [...groups.values()]
}

const amountFiatOf = (amountAtomic: bigint, decimals: number, rate: Decimal) => dec(fromAtomic(amountAtomic, decimals)).mul(rate).toDecimalPlaces(8)

export type IngestReport = { created: number; confirmed: number; dropped: number; invoices: number }

/** Applies one scan result: upserts payments, detects drops, recomputes invoices. */
export const ingestScanResult = async (group: WatchGroup, result: Pick<ScanResult, 'transfers' | 'complete'>): Promise<IngestReport> => {
  const optionById = new Map(group.options.map(option => [option.id, option]))
  const targetById = new Map(group.targets.map(target => [target.optionId, target]))
  const touched = new Set<string>()
  const report: IngestReport = { created: 0, confirmed: 0, dropped: 0, invoices: 0 }
  const requiredCache = new Map<string, number>()
  const seenKeys = new Set<string>()

  for (const transfer of result.transfers) {
    const option = optionById.get(transfer.optionId)
    const target = targetById.get(transfer.optionId)
    if (!option || !target) continue
    seenKeys.add(`${transfer.txid}|${transfer.outputIndex}|${option.address}`)
    const cacheKey = `${option.invoiceId}:${option.walletId}`
    if (!requiredCache.has(cacheKey)) requiredCache.set(cacheKey, await confirmationsFor(db, { storeId: option.invoice.storeId, confirmationsOverride: option.invoice.confirmationsOverride }, option.walletId, option.chain, group.network))
    const required = requiredCache.get(cacheKey)!
    const outcome = await upsertPayment(option, target.asset, transfer, required, group.network)
    if (outcome.created) report.created++
    if (outcome.becameConfirmed) report.confirmed++
    if (outcome.changed) touched.add(option.invoiceId)
  }

  // complete scanners re-report every transfer: a pending payment missing three times was dropped
  if (result.complete) {
    const pending = await db.payment.findMany({ where: { paymentOptionId: { in: [...optionById.keys()] }, status: 'pending', simulated: false } })
    for (const payment of pending) {
      if (seenKeys.has(`${payment.txid}|${payment.outputIndex}|${payment.toAddress}`)) continue
      const misses = Number((payment.raw as { misses?: number })?.misses ?? 0) + 1
      const dropped = misses >= 3
      await db.payment.update({ where: { id: payment.id }, data: { raw: { ...(payment.raw as object), misses }, ...(dropped ? { status: 'failed' } : {}) } })
      if (dropped && payment.invoiceId) {
        report.dropped++
        touched.add(payment.invoiceId)
      }
    }
  }

  for (const invoiceId of touched) {
    await db.$transaction(tx => recomputeInvoice(tx, invoiceId), { timeout: 20_000 })
    report.invoices++
  }
  return report
}

const upsertPayment = async (option: WatchedOption, asset: AssetDef, transfer: DetectedTransfer, required: number, network: Network) => {
  const where = { chain_network_txid_outputIndex_toAddress: { chain: option.chain, network, txid: transfer.txid, outputIndex: transfer.outputIndex, toAddress: option.address } }
  const existing = await db.payment.findUnique({ where })
  const confirmed = transfer.confirmations >= required
  const ctx = { storeId: option.invoice.storeId, livemode: option.invoice.livemode }
  if (!existing) {
    const rate = dec(option.rate)
    const payment = await db.$transaction(async tx => {
      const created = await tx.payment.create({
        data: {
          id: newId('payment'),
          storeId: option.invoice.storeId,
          livemode: option.invoice.livemode,
          invoiceId: option.invoiceId,
          paymentOptionId: option.id,
          asset: asset.code,
          chain: option.chain,
          network,
          txid: transfer.txid,
          outputIndex: transfer.outputIndex,
          fromAddress: transfer.fromAddress,
          toAddress: option.address,
          amountAtomic: transfer.amountAtomic.toString(),
          amountFiat: amountFiatOf(transfer.amountAtomic, asset.decimals, rate).toFixed(),
          rate: rate.toFixed(),
          confirmations: transfer.confirmations,
          requiredConfirmations: required,
          blockNumber: transfer.blockNumber ?? null,
          blockHash: transfer.blockHash ?? '',
          status: confirmed ? 'confirmed' : 'pending',
          detectedBy: transfer.detectedBy,
          wrongNetwork: transfer.wrongNetwork ?? false,
          confirmedAt: confirmed ? new Date() : null,
          raw: (transfer.raw ?? {}) as Prisma.InputJsonValue,
        },
      })
      if (option.derivedAddressId) {
        await tx.derivedAddress.updateMany({ where: { id: option.derivedAddressId, firstSeenAt: null }, data: { firstSeenAt: new Date(), status: 'used' } })
      }
      await emitEvent(tx, ctx, 'invoice.payment_detected', serializePayment(created))
      if (confirmed) await emitEvent(tx, ctx, 'invoice.payment_confirmed', serializePayment(created))
      return created
    })
    return { created: true, becameConfirmed: confirmed, changed: true, payment }
  }
  const revived = existing.status === 'failed' || existing.status === 'reorged'
  const becameConfirmed = confirmed && existing.status !== 'confirmed'
  const nextStatus = confirmed ? 'confirmed' : existing.status === 'confirmed' ? 'confirmed' : 'pending'
  if (!revived && !becameConfirmed && existing.confirmations === transfer.confirmations && existing.blockHash === (transfer.blockHash ?? existing.blockHash)) {
    return { created: false, becameConfirmed: false, changed: false, payment: existing }
  }
  const payment = await db.$transaction(async tx => {
    const updated = await tx.payment.update({
      where: { id: existing.id },
      data: {
        confirmations: transfer.confirmations,
        ...(transfer.blockNumber !== undefined ? { blockNumber: transfer.blockNumber } : {}),
        ...(transfer.blockHash ? { blockHash: transfer.blockHash } : {}),
        status: nextStatus,
        ...(becameConfirmed ? { confirmedAt: new Date() } : {}),
        raw: { ...(existing.raw as object), misses: 0 },
      },
    })
    if (becameConfirmed) await emitEvent(tx, ctx, 'invoice.payment_confirmed', serializePayment(updated))
    return updated
  })
  return { created: false, becameConfirmed, changed: revived || becameConfirmed || existing.status !== nextStatus, payment }
}

/** Confirmations & reorg checks for scanners that do not re-report old transfers (EVM). */
export const refreshPendingPayments = async (scanner: ChainScanner, chain: string, network: Network) => {
  if (!scanner.refresh) return 0
  const pending = await db.payment.findMany({ where: { chain, network, status: 'pending', simulated: false }, take: 200 })
  if (!pending.length) return 0
  const results = await scanner.refresh(pending.map(payment => ({ id: payment.id, txid: payment.txid, blockNumber: payment.blockNumber, blockHash: payment.blockHash, status: payment.status })))
  const touched = new Set<string>()
  for (const result of results) {
    const payment = pending.find(entry => entry.id === result.id)
    if (!payment) continue
    const ctx = { storeId: payment.storeId, livemode: payment.livemode }
    if (result.reorged) {
      const age = Date.now() - payment.detectedAt.getTime()
      // freshly broadcast txs may not have a receipt yet: only drop after a grace period
      if (age < 10 * 60_000) continue
      await db.payment.update({ where: { id: payment.id }, data: { status: 'reorged', confirmations: 0 } })
      if (payment.invoiceId) touched.add(payment.invoiceId)
      continue
    }
    const confirmed = result.confirmations >= payment.requiredConfirmations
    if (result.confirmations === payment.confirmations && !confirmed) continue
    await db.$transaction(async tx => {
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data: {
          confirmations: result.confirmations,
          ...(result.blockNumber !== undefined ? { blockNumber: result.blockNumber } : {}),
          ...(result.blockHash ? { blockHash: result.blockHash } : {}),
          ...(confirmed ? { status: 'confirmed', confirmedAt: new Date() } : {}),
        },
      })
      if (confirmed) await emitEvent(tx, ctx, 'invoice.payment_confirmed', serializePayment(updated))
    })
    if (confirmed && payment.invoiceId) touched.add(payment.invoiceId)
  }
  for (const invoiceId of touched) await db.$transaction(tx => recomputeInvoice(tx, invoiceId), { timeout: 20_000 })
  return results.length
}

// ───────────────────────────── Test-mode simulator ─────────────────────────────

export type SimulateInput = { asset?: string; mode?: 'exact' | 'partial' | 'over'; confirm?: boolean; amountAtomic?: string }

/**
 * Stripe-like test helper: fakes an on-chain payment on a test-mode invoice so
 * merchants can exercise their webhooks without touching a blockchain.
 */
export const simulatePayment = async (ctx: Ctx, invoiceId: string, input: SimulateInput = {}) => {
  if (ctx.livemode) throw invalid('livemode_simulation', 'Payments can only be simulated in test mode')
  if (ctx.actor.type !== 'public') requirePermission(ctx, 'payments:write')
  const invoice = await getInvoice(ctx, invoiceId)
  let option = invoice.options.find(entry => entry.active && (!input.asset || entry.asset === input.asset))
  if (!option || option.quoteExpiresAt < new Date()) {
    const assetCode = input.asset ?? option?.asset
    if (!assetCode) {
      const first = (await availablePaymentAssets(ctx.storeId, false, invoice.allowedAssets))[0]
      if (!first) throw invalid('no_wallet', 'Add a test-mode wallet first (Settings → Wallets)')
      option = await quoteInvoice(ctx.storeId, false, invoiceId, first.asset.code)
    } else {
      option = await quoteInvoice(ctx.storeId, false, invoiceId, assetCode)
    }
  }
  const asset = findAsset(option.asset, await customAssets(ctx.storeId, false))
  if (!asset) throw notFound('asset', option.asset)
  const due = BigInt(dec(option.amountAtomic).toFixed(0))
  const amount = input.amountAtomic ? BigInt(input.amountAtomic) : input.mode === 'partial' ? due / 2n : input.mode === 'over' ? (due * 120n) / 100n : due
  if (amount <= 0n) throw invalid('invalid_amount', 'Amount must be positive')
  const required = await confirmationsFor(db, invoice, option.walletId, option.chain, 'testnet')
  const payment = await db.$transaction(async tx => {
    const rate = dec(option!.rate)
    const confirmations = input.confirm ? Math.max(required, 1) : 0
    const created = await tx.payment.create({
      data: {
        id: newId('payment'),
        storeId: ctx.storeId,
        livemode: false,
        invoiceId,
        paymentOptionId: option!.id,
        asset: asset.code,
        chain: option!.chain,
        network: 'testnet',
        txid: `sim_${randomBase62(40)}`,
        outputIndex: 0,
        fromAddress: 'simulator',
        toAddress: option!.address,
        amountAtomic: amount.toString(),
        amountFiat: amountFiatOf(amount, asset.decimals, rate).toFixed(),
        rate: rate.toFixed(),
        confirmations,
        requiredConfirmations: required,
        status: confirmations >= required ? 'confirmed' : 'pending',
        detectedBy: 'simulator',
        simulated: true,
        confirmedAt: confirmations >= required ? new Date() : null,
      },
    })
    // Same side effect as a real on-chain detection: the address is now used (never recycled).
    if (option!.derivedAddressId) await tx.derivedAddress.updateMany({ where: { id: option!.derivedAddressId, firstSeenAt: null }, data: { firstSeenAt: new Date(), status: 'used' } })
    await emitEvent(tx, ctx, 'invoice.payment_detected', serializePayment(created))
    if (created.status === 'confirmed') await emitEvent(tx, ctx, 'invoice.payment_confirmed', serializePayment(created))
    await recomputeInvoice(tx, invoiceId)
    return created
  })
  return payment
}

/** Confirms simulated payments (dashboard button, and the worker after a short delay). */
export const confirmSimulatedPayments = async (filter: { invoiceId?: string; olderThanMs?: number } = {}) => {
  const pending = await db.payment.findMany({
    where: {
      simulated: true,
      status: 'pending',
      ...(filter.invoiceId ? { invoiceId: filter.invoiceId } : {}),
      ...(filter.olderThanMs ? { detectedAt: { lt: new Date(Date.now() - filter.olderThanMs) } } : {}),
    },
  })
  for (const payment of pending) {
    await db.$transaction(async tx => {
      const updated = await tx.payment.update({ where: { id: payment.id }, data: { status: 'confirmed', confirmations: Math.max(payment.requiredConfirmations, 1), confirmedAt: new Date() } })
      await emitEvent(tx, { storeId: payment.storeId, livemode: false }, 'invoice.payment_confirmed', serializePayment(updated))
      if (payment.invoiceId) await recomputeInvoice(tx, payment.invoiceId)
    })
  }
  return pending.length
}

// ───────────────────────────── Queries ─────────────────────────────

export const listPayments = (ctx: Ctx, params: PageParams & { invoiceId?: string; asset?: string; status?: string } = {}) =>
  paginate(params, args =>
    db.payment.findMany({
      where: {
        storeId: ctx.storeId,
        livemode: ctx.livemode,
        ...(params.invoiceId ? { invoiceId: params.invoiceId } : {}),
        ...(params.asset ? { asset: params.asset } : {}),
        ...(params.status ? { status: params.status } : {}),
      },
      orderBy: [{ detectedAt: 'desc' }, { id: 'desc' }],
      ...args,
    }),
  )

export const ORDER_PAYMENTS = ORDER_NEWEST
