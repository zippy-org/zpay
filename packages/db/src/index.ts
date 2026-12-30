import { Prisma, PrismaClient } from '@prisma/client'

export * from '@prisma/client'

const globalForPrisma = globalThis as unknown as { __zpayPrisma?: PrismaClient }

/** Shared Prisma client (one per process, survives Next.js hot reloads). */
export const db: PrismaClient =
  globalForPrisma.__zpayPrisma ??
  new PrismaClient({
    log: process.env.PRISMA_LOG === '1' ? ['query', 'warn', 'error'] : ['warn', 'error'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.__zpayPrisma = db

export type Tx = Prisma.TransactionClient
export type DbClient = PrismaClient | Prisma.TransactionClient

export const Decimal = Prisma.Decimal
export type Decimal = Prisma.Decimal
