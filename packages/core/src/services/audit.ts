import { db, type DbClient } from '@zpay/db'
import { newId } from '../lib/ids'
import { actorRef, type Ctx } from './context'

export const audit = async (ctx: Ctx, action: string, target: { type: string; id: string }, data: Record<string, unknown> = {}, client: DbClient = db) => {
  await client.auditLog.create({
    data: {
      id: newId('audit'),
      storeId: ctx.storeId,
      ...actorRef(ctx.actor),
      action,
      targetType: target.type,
      targetId: target.id,
      data: JSON.parse(JSON.stringify(data, (_, value) => (typeof value === 'bigint' ? value.toString() : value))),
      ip: ctx.ip ?? '',
    },
  })
}

export const listAuditLogs = (storeId: string, take = 100, cursor?: string) =>
  db.auditLog.findMany({ where: { storeId }, orderBy: { createdAt: 'desc' }, take, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) })
