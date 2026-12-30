import { forbidden } from '../lib/errors'
import { can, type Ctx, type Permission } from './context'

export const requirePermission = (ctx: Ctx, permission: Permission) => {
  if (!can(ctx.actor, permission)) throw forbidden(`Missing permission: ${permission}`)
}
