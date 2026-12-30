/**
 * ZPay worker: chain scanning, invoice deadlines, webhooks, emails, rates,
 * subscriptions and treasury jobs. Several replicas can run; one holds the
 * leader lease (stored in Postgres) and executes the jobs.
 */
import { hostname } from 'node:os'
import { randomUUID } from 'node:crypto'
import { db } from '@zpay/db'
import {
  autoSweep,
  confirmSimulatedPayments,
  confirmSweeps,
  detectForeignDeposits,
  expireStaleSessions,
  installLifecycle,
  processInvoiceDeadlines,
  processOutbox,
  processSubscriptions,
  processWebhookDeliveries,
  purgeApiRequestLogs,
  purgeIdempotencyKeys,
  refreshRates,
  releaseUnusedAddresses,
  scanAllChains,
  setServerSetting,
} from '@zpay/core'

installLifecycle()

const VERSION = '0.1.0'
const workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`
const LEASE_MS = 45_000
const scanInterval = Number(process.env.WORKER_SCAN_INTERVAL_MS ?? 15_000)

type Job = { name: string; everyMs: number; run: () => Promise<unknown>; lastRun?: number; running?: boolean; lastResult?: string }

const jobs: Job[] = [
  { name: 'scan-chains', everyMs: scanInterval, run: () => scanAllChains() },
  { name: 'webhooks', everyMs: 3_000, run: () => processWebhookDeliveries() },
  { name: 'outbox', everyMs: 5_000, run: () => processOutbox() },
  { name: 'invoice-deadlines', everyMs: 20_000, run: () => processInvoiceDeadlines() },
  { name: 'checkout-sessions', everyMs: 60_000, run: () => expireStaleSessions() },
  { name: 'simulated-payments', everyMs: 5_000, run: () => confirmSimulatedPayments({ olderThanMs: 12_000 }) },
  { name: 'rates', everyMs: 60_000, run: () => refreshRates() },
  { name: 'subscriptions', everyMs: 60_000, run: () => processSubscriptions() },
  { name: 'sweeps', everyMs: 60_000, run: () => confirmSweeps() },
  { name: 'auto-sweep', everyMs: 60 * 60_000, run: () => autoSweep() },
  { name: 'address-recycling', everyMs: 60 * 60_000, run: () => releaseUnusedAddresses() },
  { name: 'wrong-network', everyMs: 60 * 60_000, run: () => detectForeignDeposits() },
  { name: 'idempotency-gc', everyMs: 60 * 60_000, run: () => purgeIdempotencyKeys() },
  { name: 'api-log-retention', everyMs: 6 * 60 * 60_000, run: () => purgeApiRequestLogs() },
]

const log = (level: 'info' | 'warn' | 'error', message: string, extra: Record<string, unknown> = {}) =>
  console[level === 'info' ? 'log' : level](JSON.stringify({ ts: new Date().toISOString(), level, worker: workerId, message, ...extra }))

/** Compare-and-swap lease in ServerSetting `worker.leader`. */
const acquireLease = async (): Promise<boolean> => {
  const now = Date.now()
  const value = { id: workerId, until: now + LEASE_MS }
  const updated = await db.$executeRaw`
    INSERT INTO "ServerSetting" ("key", "value", "updatedAt") VALUES ('worker.leader', ${JSON.stringify(value)}::jsonb, NOW())
    ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = NOW()
    WHERE ("ServerSetting"."value"->>'id') = ${workerId} OR (("ServerSetting"."value"->>'until')::bigint) < ${now}`
  return updated === 1
}

const runJob = async (job: Job) => {
  if (job.running) return
  job.running = true
  const started = Date.now()
  try {
    const result = await job.run()
    job.lastResult = `ok ${Date.now() - started}ms`
    if (job.name === 'scan-chains' && Array.isArray(result)) {
      const failed = result.filter((entry: { ok: boolean }) => !entry.ok)
      if (failed.length) log('warn', 'chain scan errors', { failed })
    }
  } catch (error) {
    job.lastResult = `error: ${(error as Error).message.slice(0, 200)}`
    log('error', `job ${job.name} failed`, { error: (error as Error).message })
  } finally {
    job.lastRun = Date.now()
    job.running = false
  }
}

let stopping = false
let leader = false

const tick = async () => {
  try {
    const isLeader = await acquireLease()
    if (isLeader !== leader) log('info', isLeader ? 'acquired leadership' : 'standing by (another worker leads)')
    leader = isLeader
  } catch (error) {
    log('error', 'lease check failed', { error: (error as Error).message })
    leader = false
  }
  if (!leader) return
  const now = Date.now()
  for (const job of jobs) if (!job.lastRun || now - job.lastRun >= job.everyMs) void runJob(job)
}

const heartbeat = async () => {
  if (!leader) return
  await setServerSetting('worker.heartbeat', {
    at: new Date().toISOString(),
    version: VERSION,
    worker: workerId,
    jobs: Object.fromEntries(jobs.map(job => [job.name, `${job.lastRun ? new Date(job.lastRun).toISOString() : 'never'} · ${job.lastResult ?? 'pending'}`])),
  }).catch(() => undefined)
}

log('info', 'ZPay worker starting', { version: VERSION, scanInterval })
const loop = setInterval(() => void tick(), 1_000)
const beat = setInterval(() => void heartbeat(), 15_000)
void tick()

const shutdown = async (signal: string) => {
  if (stopping) return
  stopping = true
  log('info', `received ${signal}, draining`)
  clearInterval(loop)
  clearInterval(beat)
  const deadline = Date.now() + 20_000
  while (jobs.some(job => job.running) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 200))
  await db.$executeRaw`DELETE FROM "ServerSetting" WHERE "key" = 'worker.leader' AND ("value"->>'id') = ${workerId}`.catch(() => undefined)
  await db.$disconnect()
  process.exit(0)
}
process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
