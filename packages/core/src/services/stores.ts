import { db } from '@zpay/db'
import { forbidden, invalid, notFound } from '../lib/errors'
import { newId, newToken } from '../lib/ids'
import { isFiat } from '../lib/money'
import { sha256Hex } from '../lib/encryption'
import { audit } from './audit'
import type { Ctx, Role } from './context'
import { ROLES } from './context'
import { appUrl, queueEmail } from './emails'
import { requirePermission } from './guard'
import { parseStoreSettings, storeSettingsSchema, type StoreSettings } from './settings'
import { createDefaultThemes } from './themes'

export const createStore = async (userId: string, input: { name: string; defaultCurrency?: string; websiteUrl?: string }) => {
  const currency = (input.defaultCurrency ?? 'USD').toUpperCase()
  if (!isFiat(currency)) throw invalid('invalid_currency', `Unsupported currency ${currency}`, 'default_currency')
  if (!input.name.trim()) throw invalid('invalid_name', 'Give your store a name', 'name')
  return db.$transaction(async tx => {
    const store = await tx.store.create({
      data: { id: newId('store'), name: input.name.trim(), defaultCurrency: currency, websiteUrl: input.websiteUrl ?? '', settings: storeSettingsSchema.parse({}) },
    })
    await tx.membership.create({ data: { id: newId('membership'), storeId: store.id, userId, role: 'owner' } })
    await createDefaultThemes(store.id, tx)
    return store
  })
}

export const listStoresForUser = (userId: string) =>
  db.membership.findMany({ where: { userId, store: { archivedAt: null } }, include: { store: true }, orderBy: { createdAt: 'asc' } })

/** Resolves the caller's role in a store, or throws. */
export const getMembership = async (userId: string, storeId: string) => {
  const membership = await db.membership.findUnique({ where: { storeId_userId: { storeId, userId } }, include: { store: true } })
  if (!membership || membership.store.archivedAt) throw notFound('store', storeId)
  return membership
}

export const getStore = async (storeId: string) => {
  const store = await db.store.findUnique({ where: { id: storeId } })
  if (!store) throw notFound('store', storeId)
  return { ...store, parsedSettings: parseStoreSettings(store.settings) }
}

export type StorePatch = Partial<{
  name: string
  defaultCurrency: string
  timezone: string
  supportEmail: string
  supportUrl: string
  websiteUrl: string
  termsUrl: string
  privacyUrl: string
  statementDescriptor: string
  logoUrl: string
  iconUrl: string
  brandColor: string
}>

export const updateStore = async (ctx: Ctx, patch: StorePatch) => {
  requirePermission(ctx, 'settings:write')
  if (patch.defaultCurrency && !isFiat(patch.defaultCurrency)) throw invalid('invalid_currency', 'Unsupported currency', 'default_currency')
  if (patch.brandColor && !/^#[0-9a-fA-F]{6}$/.test(patch.brandColor)) throw invalid('invalid_color', 'Expected #RRGGBB', 'brand_color')
  const store = await db.store.update({ where: { id: ctx.storeId }, data: { ...patch, ...(patch.defaultCurrency ? { defaultCurrency: patch.defaultCurrency.toUpperCase() } : {}) } })
  await audit(ctx, 'store.updated', { type: 'store', id: ctx.storeId }, patch)
  return store
}

export const updateStoreSettings = async (ctx: Ctx, patch: Partial<StoreSettings>) => {
  requirePermission(ctx, 'settings:write')
  const store = await getStore(ctx.storeId)
  const settings = storeSettingsSchema.parse({ ...store.parsedSettings, ...patch })
  await db.store.update({ where: { id: ctx.storeId }, data: { settings } })
  await audit(ctx, 'store.settings_updated', { type: 'store', id: ctx.storeId }, patch)
  return settings
}

export const completeOnboarding = (ctx: Ctx) => db.store.update({ where: { id: ctx.storeId }, data: { onboardedAt: new Date() } })

export const archiveStore = async (ctx: Ctx) => {
  requirePermission(ctx, 'store:delete')
  await db.store.update({ where: { id: ctx.storeId }, data: { archivedAt: new Date() } })
  await audit(ctx, 'store.archived', { type: 'store', id: ctx.storeId })
}

// ───────────── Team ─────────────

export const listMembers = (ctx: Ctx) =>
  db.membership.findMany({ where: { storeId: ctx.storeId }, include: { user: { select: { id: true, email: true, name: true, totpEnabled: true } } }, orderBy: { createdAt: 'asc' } })

export const listInvitations = (ctx: Ctx) =>
  db.invitation.findMany({ where: { storeId: ctx.storeId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })

export const inviteMember = async (ctx: Ctx, input: { email: string; role: Role }) => {
  requirePermission(ctx, 'team:write')
  if (!ROLES.includes(input.role)) throw invalid('invalid_role', 'Unknown role', 'role')
  if (input.role === 'owner' && !(ctx.actor.type === 'user' && ctx.actor.role === 'owner')) throw forbidden('Only owners can invite owners')
  const email = input.email.trim().toLowerCase()
  const existing = await db.membership.findFirst({ where: { storeId: ctx.storeId, user: { email } } })
  if (existing) throw invalid('already_member', 'This person is already a member', 'email')
  const token = newToken()
  const store = await getStore(ctx.storeId)
  const invitation = await db.invitation.create({
    data: {
      id: sha256Hex(token),
      storeId: ctx.storeId,
      email,
      role: input.role,
      invitedById: ctx.actor.type === 'user' ? ctx.actor.userId : '',
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    },
  })
  await queueEmail(email, {
    subject: `You're invited to ${store.name} on ZPay`,
    heading: `Join ${store.name}`,
    paragraphs: [`You have been invited to join ${store.name} as ${input.role}. The invitation is valid for 7 days.`],
    action: { label: 'Accept invitation', url: appUrl(`/invite/${token}`) },
    brandColor: store.brandColor,
  })
  await audit(ctx, 'team.invited', { type: 'invitation', id: invitation.id }, { email, role: input.role })
  return { invitation, url: appUrl(`/invite/${token}`) }
}

export const getInvitation = async (token: string) => {
  const invitation = await db.invitation.findUnique({ where: { id: sha256Hex(token) }, include: { store: { select: { name: true } } } })
  if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt < new Date()) throw invalid('invalid_invitation', 'This invitation is invalid or expired')
  return invitation
}

export const acceptInvitation = async (token: string, userId: string) => {
  const invitation = await getInvitation(token)
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } })
  if (user.email !== invitation.email) throw forbidden(`This invitation was sent to ${invitation.email}`)
  await db.$transaction([
    db.membership.upsert({
      where: { storeId_userId: { storeId: invitation.storeId, userId } },
      create: { id: newId('membership'), storeId: invitation.storeId, userId, role: invitation.role },
      update: { role: invitation.role },
    }),
    db.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } }),
  ])
  return invitation.storeId
}

export const revokeInvitation = async (ctx: Ctx, id: string) => {
  requirePermission(ctx, 'team:write')
  await db.invitation.updateMany({ where: { id, storeId: ctx.storeId }, data: { revokedAt: new Date() } })
}

const ownerCount = (storeId: string) => db.membership.count({ where: { storeId, role: 'owner' } })

export const updateMemberRole = async (ctx: Ctx, membershipId: string, role: Role) => {
  requirePermission(ctx, 'team:write')
  const membership = await db.membership.findFirst({ where: { id: membershipId, storeId: ctx.storeId } })
  if (!membership) throw notFound('member', membershipId)
  if ((membership.role === 'owner' || role === 'owner') && !(ctx.actor.type === 'user' && ctx.actor.role === 'owner')) throw forbidden('Only owners can change owners')
  if (membership.role === 'owner' && role !== 'owner' && (await ownerCount(ctx.storeId)) <= 1) throw invalid('last_owner', 'A store needs at least one owner')
  await db.membership.update({ where: { id: membershipId }, data: { role } })
  await audit(ctx, 'team.role_changed', { type: 'membership', id: membershipId }, { role })
}

export const removeMember = async (ctx: Ctx, membershipId: string) => {
  requirePermission(ctx, 'team:write')
  const membership = await db.membership.findFirst({ where: { id: membershipId, storeId: ctx.storeId } })
  if (!membership) throw notFound('member', membershipId)
  if (membership.role === 'owner' && (await ownerCount(ctx.storeId)) <= 1) throw invalid('last_owner', 'A store needs at least one owner')
  await db.membership.delete({ where: { id: membershipId } })
  await audit(ctx, 'team.removed', { type: 'membership', id: membershipId })
}
