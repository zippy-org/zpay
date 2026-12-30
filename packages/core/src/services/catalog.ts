import { db, type Coupon, type DbClient, type Prisma, type PromotionCode } from '@zpay/db'
import { invalid, notFound } from '../lib/errors'
import { newId } from '../lib/ids'
import { Decimal, dec, isFiat, roundFiat } from '../lib/money'
import { ORDER_NEWEST, paginate, type PageParams } from '../lib/pagination'
import type { Ctx } from './context'
import { emitEvent } from './events'
import { requirePermission } from './guard'
import { serializePrice, serializeProduct } from './serialize'

// ───────────── Products ─────────────

export type ProductInput = { name: string; description?: string; images?: string[]; unitLabel?: string; active?: boolean; metadata?: Record<string, string> }

const validateImages = (images: string[] = []) => {
  if (images.length > 8) throw invalid('too_many_images', 'At most 8 images', 'images')
  for (const image of images) if (!/^(https?:\/\/|\/api\/files\/)/.test(image)) throw invalid('invalid_image', 'Images must be http(s) URLs or uploaded files', 'images')
  return images
}

export const createProduct = async (ctx: Ctx, input: ProductInput & { price?: PriceInput }) => {
  requirePermission(ctx, 'catalog:write')
  if (!input.name?.trim()) throw invalid('name_required', 'Name your product', 'name')
  return db.$transaction(async tx => {
    const product = await tx.product.create({
      data: {
        id: newId('product'),
        storeId: ctx.storeId,
        livemode: ctx.livemode,
        name: input.name.trim(),
        description: input.description?.trim() ?? '',
        images: validateImages(input.images),
        unitLabel: input.unitLabel ?? '',
        active: input.active ?? true,
        metadata: input.metadata ?? {},
      },
    })
    await emitEvent(tx, ctx, 'product.created', serializeProduct(product))
    if (input.price) await createPrice(ctx, { ...input.price, productId: product.id }, tx)
    return tx.product.findUniqueOrThrow({ where: { id: product.id }, include: { prices: true } })
  })
}

export const getProduct = async (ctx: Ctx, id: string, client: DbClient = db) => {
  const product = await client.product.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode }, include: { prices: { orderBy: { createdAt: 'asc' } } } })
  if (!product) throw notFound('product', id)
  return product
}

export const listProducts = (ctx: Ctx, params: PageParams & { active?: boolean; query?: string } = {}) =>
  paginate(params, args =>
    db.product.findMany({
      where: {
        storeId: ctx.storeId,
        livemode: ctx.livemode,
        ...(params.active !== undefined ? { active: params.active } : {}),
        ...(params.query ? { OR: [{ name: { contains: params.query, mode: 'insensitive' } }, { id: params.query }] } : {}),
      },
      include: { prices: { where: { active: true }, orderBy: { createdAt: 'asc' } } },
      orderBy: ORDER_NEWEST,
      ...args,
    }),
  )

export const updateProduct = async (ctx: Ctx, id: string, patch: Partial<ProductInput>) => {
  requirePermission(ctx, 'catalog:write')
  await getProduct(ctx, id)
  const product = await db.product.update({
    where: { id },
    data: {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.images !== undefined ? { images: validateImages(patch.images) } : {}),
      ...(patch.unitLabel !== undefined ? { unitLabel: patch.unitLabel } : {}),
      ...(patch.active !== undefined ? { active: patch.active } : {}),
      ...(patch.metadata !== undefined ? { metadata: patch.metadata } : {}),
    },
    include: { prices: true },
  })
  await emitEvent(db, ctx, 'product.updated', serializeProduct(product))
  return product
}

export const deleteProduct = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'catalog:write')
  await getProduct(ctx, id)
  const used = await db.subscription.count({ where: { productId: id, status: { in: ['active', 'trialing', 'past_due'] } } })
  if (used) throw invalid('product_in_use', 'This product has active subscriptions: archive it instead')
  await db.product.update({ where: { id }, data: { active: false } })
}

// ───────────── Prices ─────────────

export type PriceInput = {
  productId?: string
  currency: string
  unitAmount?: string | null
  customUnitAmount?: { minimum?: string; maximum?: string; preset?: string } | null
  type?: 'one_time' | 'recurring'
  interval?: 'day' | 'week' | 'month' | 'year'
  intervalCount?: number
  trialDays?: number
  nickname?: string
  metadata?: Record<string, string>
}

export const createPrice = async (ctx: Ctx, input: PriceInput, client: DbClient = db) => {
  requirePermission(ctx, 'catalog:write')
  if (!input.productId) throw invalid('product_required', 'A price needs a product', 'product')
  await getProduct(ctx, input.productId, client)
  const currency = input.currency.toUpperCase()
  if (!isFiat(currency) && !['BTC', 'ETH', 'USDT', 'USDC'].includes(currency)) throw invalid('invalid_currency', `Unsupported currency ${currency}`, 'currency')
  const type = input.type ?? (input.interval ? 'recurring' : 'one_time')
  if (type === 'recurring' && !input.interval) throw invalid('interval_required', 'Recurring prices need an interval', 'interval')
  if (type === 'recurring' && input.customUnitAmount) throw invalid('invalid_price', 'Recurring prices need a fixed amount', 'custom_unit_amount')
  if (!input.unitAmount && !input.customUnitAmount) throw invalid('amount_required', 'Set an amount or allow customers to choose it', 'unit_amount')
  const unitAmount = input.unitAmount ? roundFiat(input.unitAmount, currency) : null
  if (unitAmount && unitAmount.lte(0)) throw invalid('invalid_amount', 'Amount must be positive', 'unit_amount')
  const intervalCount = input.intervalCount ?? 1
  if (intervalCount < 1 || intervalCount > 36) throw invalid('invalid_interval_count', 'Interval count must be 1-36', 'interval_count')
  const price = await client.price.create({
    data: {
      id: newId('price'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      productId: input.productId,
      currency,
      unitAmount: unitAmount?.toFixed() ?? null,
      customUnitAmount: (input.customUnitAmount ?? undefined) as Prisma.InputJsonValue | undefined,
      type,
      interval: type === 'recurring' ? input.interval : null,
      intervalCount,
      trialDays: input.trialDays ?? 0,
      nickname: input.nickname ?? '',
      metadata: input.metadata ?? {},
    },
  })
  await emitEvent(client, ctx, 'price.created', serializePrice(price))
  return price
}

export const getPrice = async (ctx: Pick<Ctx, 'storeId' | 'livemode'>, id: string, client: DbClient = db) => {
  const price = await client.price.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode }, include: { product: true } })
  if (!price) throw notFound('price', id)
  return price
}

export const listPrices = (ctx: Ctx, params: PageParams & { productId?: string; active?: boolean; type?: string } = {}) =>
  paginate(params, args =>
    db.price.findMany({
      where: {
        storeId: ctx.storeId,
        livemode: ctx.livemode,
        ...(params.productId ? { productId: params.productId } : {}),
        ...(params.active !== undefined ? { active: params.active } : {}),
        ...(params.type ? { type: params.type } : {}),
      },
      include: { product: true },
      orderBy: ORDER_NEWEST,
      ...args,
    }),
  )

/** Prices are immutable once created (like Stripe): only activity, nickname and metadata change. */
export const updatePrice = async (ctx: Ctx, id: string, patch: { active?: boolean; nickname?: string; metadata?: Record<string, string> }) => {
  requirePermission(ctx, 'catalog:write')
  await getPrice(ctx, id)
  return db.price.update({ where: { id }, data: patch })
}

// ───────────── Coupons & promotion codes ─────────────

export type CouponInput = {
  name: string
  percentOff?: number | null
  amountOff?: string | null
  currency?: string | null
  duration?: 'once' | 'repeating' | 'forever'
  durationInCycles?: number | null
  maxRedemptions?: number | null
  redeemBy?: Date | null
  metadata?: Record<string, string>
}

export const createCoupon = async (ctx: Ctx, input: CouponInput) => {
  requirePermission(ctx, 'catalog:write')
  const hasPercent = input.percentOff !== undefined && input.percentOff !== null
  const hasAmount = Boolean(input.amountOff)
  if (hasPercent === hasAmount) throw invalid('invalid_coupon', 'Set either a percentage or an amount off')
  if (hasPercent && (input.percentOff! <= 0 || input.percentOff! > 100)) throw invalid('invalid_percent', 'Percentage must be between 0 and 100', 'percent_off')
  if (hasAmount && !input.currency) throw invalid('currency_required', 'Amount coupons need a currency', 'currency')
  const duration = input.duration ?? 'once'
  if (duration === 'repeating' && !input.durationInCycles) throw invalid('cycles_required', 'Repeating coupons need a number of cycles', 'duration_in_cycles')
  return db.coupon.create({
    data: {
      id: newId('coupon'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      name: input.name.trim() || (hasPercent ? `${input.percentOff}% off` : `${input.amountOff} ${input.currency} off`),
      percentOff: hasPercent ? input.percentOff : null,
      amountOff: hasAmount ? roundFiat(input.amountOff!, input.currency!).toFixed() : null,
      currency: input.currency?.toUpperCase() ?? null,
      duration,
      durationInCycles: duration === 'repeating' ? input.durationInCycles : null,
      maxRedemptions: input.maxRedemptions ?? null,
      redeemBy: input.redeemBy ?? null,
      metadata: input.metadata ?? {},
    },
  })
}

export const listCoupons = (ctx: Ctx, params: PageParams = {}) =>
  paginate(params, args => db.coupon.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode }, include: { promotionCodes: true }, orderBy: ORDER_NEWEST, ...args }))

export const getCoupon = async (ctx: Ctx, id: string) => {
  const coupon = await db.coupon.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode }, include: { promotionCodes: true } })
  if (!coupon) throw notFound('coupon', id)
  return coupon
}

export const updateCoupon = async (ctx: Ctx, id: string, patch: { name?: string; valid?: boolean; metadata?: Record<string, string> }) => {
  requirePermission(ctx, 'catalog:write')
  await getCoupon(ctx, id)
  return db.coupon.update({ where: { id }, data: patch })
}

export const deleteCoupon = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'catalog:write')
  await getCoupon(ctx, id)
  await db.coupon.update({ where: { id }, data: { valid: false } })
  await db.promotionCode.updateMany({ where: { couponId: id }, data: { active: false } })
}

export const createPromotionCode = async (ctx: Ctx, input: { couponId: string; code: string; maxRedemptions?: number | null; expiresAt?: Date | null; firstTimeOnly?: boolean; minimumAmount?: string | null }) => {
  requirePermission(ctx, 'catalog:write')
  await getCoupon(ctx, input.couponId)
  const code = input.code.trim().toUpperCase()
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw invalid('invalid_code', 'Codes use 3-40 letters, digits, - or _', 'code')
  const existing = await db.promotionCode.findUnique({ where: { storeId_livemode_code: { storeId: ctx.storeId, livemode: ctx.livemode, code } } })
  if (existing) throw invalid('code_taken', 'This code already exists', 'code')
  return db.promotionCode.create({
    data: {
      id: newId('promotionCode'),
      storeId: ctx.storeId,
      livemode: ctx.livemode,
      couponId: input.couponId,
      code,
      maxRedemptions: input.maxRedemptions ?? null,
      expiresAt: input.expiresAt ?? null,
      firstTimeOnly: input.firstTimeOnly ?? false,
      minimumAmount: input.minimumAmount ?? null,
    },
    include: { coupon: true },
  })
}

export const listPromotionCodes = (ctx: Ctx, params: PageParams & { couponId?: string } = {}) =>
  paginate(params, args =>
    db.promotionCode.findMany({ where: { storeId: ctx.storeId, livemode: ctx.livemode, ...(params.couponId ? { couponId: params.couponId } : {}) }, include: { coupon: true }, orderBy: ORDER_NEWEST, ...args }),
  )

export const updatePromotionCode = async (ctx: Ctx, id: string, patch: { active?: boolean }) => {
  requirePermission(ctx, 'catalog:write')
  const code = await db.promotionCode.findFirst({ where: { id, storeId: ctx.storeId, livemode: ctx.livemode } })
  if (!code) throw notFound('promotion code', id)
  return db.promotionCode.update({ where: { id }, data: patch, include: { coupon: true } })
}

/** Validates a code typed at checkout and returns it with its coupon. */
export const resolvePromotionCode = async (
  ctx: Pick<Ctx, 'storeId' | 'livemode'>,
  rawCode: string,
  context: { currency: string; subtotal: Decimal; customerEmail?: string },
  client: DbClient = db,
): Promise<PromotionCode & { coupon: Coupon }> => {
  const code = rawCode.trim().toUpperCase()
  const promo = await client.promotionCode.findUnique({ where: { storeId_livemode_code: { storeId: ctx.storeId, livemode: ctx.livemode, code } }, include: { coupon: true } })
  const now = new Date()
  const fail = () => invalid('invalid_promotion_code', 'This code is invalid or expired', 'promotion_code')
  if (!promo || !promo.active || !promo.coupon.valid) throw fail()
  if (promo.expiresAt && promo.expiresAt < now) throw fail()
  if (promo.coupon.redeemBy && promo.coupon.redeemBy < now) throw fail()
  if (promo.maxRedemptions !== null && promo.timesRedeemed >= promo.maxRedemptions) throw fail()
  if (promo.coupon.maxRedemptions !== null && promo.coupon.timesRedeemed >= promo.coupon.maxRedemptions) throw fail()
  if (promo.coupon.amountOff && promo.coupon.currency !== context.currency.toUpperCase()) throw invalid('invalid_promotion_code', `This code only applies to ${promo.coupon.currency} payments`, 'promotion_code')
  if (promo.minimumAmount && context.subtotal.lt(promo.minimumAmount)) throw invalid('invalid_promotion_code', `This code requires a minimum of ${dec(promo.minimumAmount).toFixed()} ${context.currency}`, 'promotion_code')
  if (promo.firstTimeOnly && context.customerEmail) {
    const previous = await client.invoice.count({ where: { storeId: ctx.storeId, livemode: ctx.livemode, customerEmail: context.customerEmail.toLowerCase(), status: 'paid' } })
    if (previous > 0) throw invalid('invalid_promotion_code', 'This code is reserved for first orders', 'promotion_code')
  }
  return promo
}

/** Discount amount of a coupon on a subtotal (never more than the subtotal). */
export const discountFor = (coupon: Pick<Coupon, 'percentOff' | 'amountOff'>, subtotal: Decimal, currency: string): Decimal => {
  const raw = coupon.percentOff ? subtotal.mul(coupon.percentOff).div(100) : dec(coupon.amountOff)
  return roundFiat(Decimal.min(raw, subtotal), currency)
}

export const redeemPromotionCode = async (client: DbClient, promotionCodeId: string) => {
  const promo = await client.promotionCode.update({ where: { id: promotionCodeId }, data: { timesRedeemed: { increment: 1 } } })
  await client.coupon.update({ where: { id: promo.couponId }, data: { timesRedeemed: { increment: 1 } } })
}
