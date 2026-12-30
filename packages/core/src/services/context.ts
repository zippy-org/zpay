export type Actor =
  | { type: 'user'; userId: string; role: Role }
  | { type: 'api_key'; apiKeyId: string; scopes: string[] }
  | { type: 'system' }
  | { type: 'public' }

export type Role = 'owner' | 'admin' | 'developer' | 'analyst' | 'support'

/** Every merchant-scoped operation runs inside a store + mode. */
export type Ctx = {
  storeId: string
  livemode: boolean
  actor: Actor
  ip?: string
}

export const systemCtx = (storeId: string, livemode: boolean): Ctx => ({ storeId, livemode, actor: { type: 'system' } })
export const publicCtx = (storeId: string, livemode: boolean): Ctx => ({ storeId, livemode, actor: { type: 'public' } })

export const ROLES: Role[] = ['owner', 'admin', 'developer', 'analyst', 'support']

/** Permission matrix (Stripe-like). `read:*` is implied by every write of the same area. */
export const PERMISSIONS = {
  'payments:read': ['owner', 'admin', 'developer', 'analyst', 'support'],
  'payments:write': ['owner', 'admin', 'support'],
  'refunds:write': ['owner', 'admin', 'support'],
  'catalog:write': ['owner', 'admin', 'developer'],
  'customers:write': ['owner', 'admin', 'support'],
  'subscriptions:write': ['owner', 'admin', 'support'],
  'wallets:write': ['owner', 'admin'],
  'payouts:write': ['owner', 'admin'],
  'branding:write': ['owner', 'admin', 'developer'],
  'developers:write': ['owner', 'admin', 'developer'],
  'settings:write': ['owner', 'admin'],
  'team:write': ['owner', 'admin'],
  'store:delete': ['owner'],
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof PERMISSIONS

/** API key scopes map onto the same permissions; `*` = full secret key. */
export const API_SCOPES: Permission[] = Object.keys(PERMISSIONS) as Permission[]

export const can = (actor: Actor, permission: Permission): boolean => {
  switch (actor.type) {
    case 'system':
      return true
    case 'public':
      return false
    case 'user':
      return (PERMISSIONS[permission] as readonly Role[]).includes(actor.role)
    case 'api_key':
      return actor.scopes.includes('*') || actor.scopes.includes(permission) || (permission.endsWith(':read') && actor.scopes.includes(permission.replace(':read', ':write')))
  }
}

export const actorRef = (actor: Actor) => ({
  userId: actor.type === 'user' ? actor.userId : null,
  apiKeyId: actor.type === 'api_key' ? actor.apiKeyId : null,
})
