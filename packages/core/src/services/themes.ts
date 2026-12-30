import { z } from 'zod'
import { db, type DbClient } from '@zpay/db'
import { notFound } from '../lib/errors'
import { newId } from '../lib/ids'
import { audit } from './audit'
import type { Ctx } from './context'
import { requirePermission } from './guard'

export const THEME_TEMPLATES = ['stripe', 'shopify', 'minimal'] as const
export type ThemeTemplate = (typeof THEME_TEMPLATES)[number]

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Expected #RRGGBB')
const url = z.string().trim().max(2048).default('')

export const customFieldSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]{1,40}$/),
  label: z.string().trim().min(1).max(80),
  type: z.enum(['text', 'number', 'dropdown']).default('text'),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
})

/** Visual + behavioural configuration of a hosted checkout (shared by API, editor and renderer). */
export const themeConfigSchema = z.object({
  brand: z.object({ name: z.string().trim().max(80).default(''), logoUrl: url, iconUrl: url }).default({}),
  colors: z
    .object({
      accent: hex.default('#8544FA'),
      /** Stripe: left panel background · Shopify: page background */
      background: hex.default('#ffffff'),
      buttonText: hex.default('#ffffff'),
    })
    .default({}),
  appearance: z.enum(['light', 'dark', 'auto']).default('light'),
  font: z.enum(['system', 'inter', 'jakarta', 'roboto', 'serif', 'mono']).default('system'),
  radius: z.enum(['none', 'small', 'medium', 'large']).default('medium'),
  layout: z
    .object({
      showLineItemImages: z.boolean().default(true),
      /** auto = the template's native side (Stripe left, Shopify right) */
      summaryPosition: z.enum(['auto', 'left', 'right']).default('auto'),
    })
    .default({}),
  content: z
    .object({
      headline: z.string().trim().max(140).default(''),
      description: z.string().trim().max(400).default(''),
      policyHighlight: z.string().trim().max(80).default(''),
      footerText: z.string().trim().max(240).default(''),
      successMessage: z.string().trim().max(400).default(''),
    })
    .default({}),
  fields: z
    .object({
      collectName: z.boolean().default(false),
      collectPhone: z.boolean().default(false),
      collectAddress: z.enum(['none', 'billing', 'shipping']).default('none'),
      requireTerms: z.boolean().default(false),
      termsUrl: url,
      customFields: z.array(customFieldSchema).max(5).default([]),
    })
    .default({}),
  checkout: z
    .object({
      showPoweredBy: z.boolean().default(true),
      showRateTimer: z.boolean().default(true),
      showNetworkFee: z.boolean().default(true),
      browserWallets: z.boolean().default(true),
      /** asset codes displayed first */
      featuredAssets: z.array(z.string()).max(12).default(['USDT_TRON', 'USDC_BASE', 'BTC', 'ETH', 'SOL']),
    })
    .default({}),
})

export type ThemeConfig = z.infer<typeof themeConfigSchema>
export type ThemeConfigInput = z.input<typeof themeConfigSchema>

export const parseThemeConfig = (value: unknown): ThemeConfig => {
  const result = themeConfigSchema.safeParse(value ?? {})
  return result.success ? result.data : themeConfigSchema.parse({})
}

export const THEME_PRESETS: Array<{ key: string; name: string; template: ThemeTemplate; config: ThemeConfigInput }> = [
  // first preset = default theme of every new store (ZPay brand, Zippy kit violet)
  { key: 'zpay', name: 'ZPay', template: 'stripe', config: { colors: { accent: '#8544FA', background: '#ffffff' }, font: 'jakarta' } },
  { key: 'zpay-brand', name: 'ZPay · brand panel', template: 'stripe', config: { colors: { accent: '#8544FA', background: '#2A0D63' }, font: 'jakarta' } },
  { key: 'stripe', name: 'Stripe Checkout', template: 'stripe', config: { colors: { accent: '#0074d4', background: '#ffffff' } } },
  { key: 'shopify', name: 'Shopify Checkout', template: 'shopify', config: { colors: { accent: '#005bd1', background: '#ffffff' }, fields: { collectAddress: 'shipping', collectName: true } } },
  { key: 'minimal', name: 'Minimal card', template: 'minimal', config: { colors: { accent: '#111827', background: '#f6f8fa' }, radius: 'large' } },
  { key: 'minimal-dark', name: 'Minimal · dark', template: 'minimal', config: { colors: { accent: '#9C67FB', background: '#0b0d12' }, appearance: 'dark', radius: 'large' } },
]

export const createDefaultThemes = async (storeId: string, client: DbClient = db) => {
  const stripe = THEME_PRESETS[0]!
  return client.theme.create({
    data: { id: newId('theme'), storeId, name: stripe.name, template: stripe.template, config: themeConfigSchema.parse(stripe.config), isDefault: true },
  })
}

export const listThemes = (ctx: Ctx) => db.theme.findMany({ where: { storeId: ctx.storeId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] })

export const getTheme = async (ctx: Ctx, id: string) => {
  const theme = await db.theme.findFirst({ where: { id, storeId: ctx.storeId } })
  if (!theme) throw notFound('theme', id)
  return theme
}

export const createTheme = async (ctx: Ctx, input: { name: string; template: ThemeTemplate; config?: unknown; presetKey?: string }) => {
  requirePermission(ctx, 'branding:write')
  const preset = input.presetKey ? THEME_PRESETS.find(entry => entry.key === input.presetKey) : undefined
  const config = themeConfigSchema.parse(input.config ?? preset?.config ?? {})
  const theme = await db.theme.create({
    data: { id: newId('theme'), storeId: ctx.storeId, name: input.name.trim() || preset?.name || 'Untitled theme', template: preset?.template ?? input.template, config },
  })
  await audit(ctx, 'theme.created', { type: 'theme', id: theme.id })
  return theme
}

export const updateTheme = async (ctx: Ctx, id: string, patch: { name?: string; template?: ThemeTemplate; config?: unknown }) => {
  requirePermission(ctx, 'branding:write')
  await getTheme(ctx, id)
  const theme = await db.theme.update({
    where: { id },
    data: {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.template ? { template: patch.template } : {}),
      ...(patch.config !== undefined ? { config: themeConfigSchema.parse(patch.config) } : {}),
    },
  })
  await audit(ctx, 'theme.updated', { type: 'theme', id })
  return theme
}

export const setDefaultTheme = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'branding:write')
  await getTheme(ctx, id)
  await db.$transaction([
    db.theme.updateMany({ where: { storeId: ctx.storeId }, data: { isDefault: false } }),
    db.theme.update({ where: { id }, data: { isDefault: true } }),
  ])
}

export const duplicateTheme = async (ctx: Ctx, id: string) => {
  const source = await getTheme(ctx, id)
  return createTheme(ctx, { name: `${source.name} (copy)`, template: source.template as ThemeTemplate, config: source.config })
}

export const deleteTheme = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'branding:write')
  const theme = await getTheme(ctx, id)
  if (theme.isDefault) throw notFound('deletable theme (the default theme cannot be deleted)', id)
  await db.theme.delete({ where: { id } })
  await audit(ctx, 'theme.deleted', { type: 'theme', id })
}

/** Theme used to render a checkout: explicit → default → built-in Stripe preset. */
export const resolveTheme = async (storeId: string, themeId?: string | null) => {
  const theme =
    (themeId ? await db.theme.findFirst({ where: { id: themeId, storeId } }) : null) ??
    (await db.theme.findFirst({ where: { storeId, isDefault: true } }))
  return theme
    ? { template: theme.template as ThemeTemplate, config: parseThemeConfig(theme.config) }
    : { template: 'stripe' as ThemeTemplate, config: parseThemeConfig({}) }
}
