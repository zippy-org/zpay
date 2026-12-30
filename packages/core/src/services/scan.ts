import { db, type Prisma } from '@zpay/db'
import { getChain } from '../assets'
import { LightningScanner } from '../chains/adapters/lightning'
import { MoneroScanner } from '../chains/adapters/monero'
import { endpointKey, getScanner } from '../chains/registry'
import type { ChainScanner } from '../chains/types'
import { buildWatchList, ingestScanResult, refreshPendingPayments, type WatchGroup } from './payments'
import { getEndpointOverrides } from './server'
import { lightningConfigOf, moneroConfigOf } from './wallets'

const scannerFor = async (group: WatchGroup): Promise<ChainScanner | null> => {
  const family = getChain(group.chain).family
  if (family === 'lightning' || family === 'monero') {
    if (!group.walletId) return null
    const wallet = await db.wallet.findUnique({ where: { id: group.walletId } })
    if (!wallet) return null
    return family === 'lightning' ? new LightningScanner(group.network, lightningConfigOf(wallet)) : new MoneroScanner(group.network, moneroConfigOf(wallet))
  }
  return getScanner(group.chain, group.network, await getEndpointOverrides())
}

const jsonCursor = (value: unknown) => JSON.parse(JSON.stringify(value ?? {}, (_, inner) => (typeof inner === 'bigint' ? inner.toString() : inner))) as Prisma.InputJsonValue

/** Scans one chain (or one node wallet) and persists progress & health. */
export const scanGroup = async (group: WatchGroup) => {
  const stateId = group.walletId ? `wallet:${group.walletId}` : endpointKey(group.chain, group.network)
  const scanner = await scannerFor(group)
  if (!scanner) {
    await db.chainState.upsert({ where: { id: stateId }, create: { id: stateId, healthy: false, error: 'No endpoint configured' }, update: { healthy: false, error: 'No endpoint configured', lastSyncAt: new Date() } })
    return null
  }
  const state = await db.chainState.findUnique({ where: { id: stateId } })
  const started = Date.now()
  try {
    const result = await scanner.scan({ targets: group.targets, cursor: (state?.cursor ?? {}) as Record<string, unknown> })
    const report = await ingestScanResult(group, result)
    await refreshPendingPayments(scanner, group.chain, group.network)
    await db.chainState.upsert({
      where: { id: stateId },
      create: { id: stateId, lastBlock: result.tip, cursor: jsonCursor(result.cursor), healthy: true, latencyMs: Date.now() - started },
      update: { lastBlock: result.tip, cursor: jsonCursor(result.cursor), healthy: true, error: '', latencyMs: Date.now() - started, lastSyncAt: new Date() },
    })
    return report
  } catch (error) {
    const message = (error as Error).message.slice(0, 500)
    await db.chainState.upsert({ where: { id: stateId }, create: { id: stateId, healthy: false, error: message }, update: { healthy: false, error: message, lastSyncAt: new Date() } })
    throw error
  }
}

/** One full pass over every watched chain; failures are isolated per chain. */
export const scanAllChains = async (concurrency = 4) => {
  const groups = await buildWatchList()
  const results: Array<{ key: string; ok: boolean; error?: string; created?: number }> = []
  let index = 0
  const worker = async () => {
    while (index < groups.length) {
      const group = groups[index++]!
      try {
        const report = await scanGroup(group)
        results.push({ key: group.key, ok: true, created: report?.created ?? 0 })
      } catch (error) {
        results.push({ key: group.key, ok: false, error: (error as Error).message })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, groups.length) }, worker))
  return results
}
