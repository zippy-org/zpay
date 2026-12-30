import { db } from '@zpay/db'
import { CHAINS, NETWORKS } from '../assets'
import { endpointKey, getScanner, resolveEndpoint, type EndpointConfig } from '../chains/registry'
import { forbidden, invalid, notFound } from '../lib/errors'
import { getEndpointOverrides, getServerSetting, setServerSetting } from './server'
import { encrypt } from '../lib/encryption'

export type AdminActor = { userId: string; isServerAdmin: boolean }

const requireAdmin = (actor: AdminActor) => {
  if (!actor.isServerAdmin) throw forbidden('Server administrators only')
}

export const adminOverview = async (actor: AdminActor) => {
  requireAdmin(actor)
  const [users, stores, invoices, heartbeat, registration, chainStates] = await Promise.all([
    db.user.count(),
    db.store.count({ where: { archivedAt: null } }),
    db.invoice.count(),
    getServerSetting<{ at: string; version: string; jobs: Record<string, string> }>('worker.heartbeat'),
    getServerSetting<{ open: boolean }>('registration'),
    db.chainState.findMany({ orderBy: { id: 'asc' } }),
  ])
  return { users, stores, invoices, heartbeat, registrationOpen: registration?.open ?? false, chainStates }
}

export const listUsers = async (actor: AdminActor) => {
  requireAdmin(actor)
  return db.user.findMany({
    orderBy: { createdAt: 'asc' },
    select: { id: true, email: true, name: true, isServerAdmin: true, disabledAt: true, totpEnabled: true, createdAt: true, memberships: { select: { role: true, store: { select: { id: true, name: true } } } } },
  })
}

export const setUserFlags = async (actor: AdminActor, userId: string, patch: { isServerAdmin?: boolean; disabled?: boolean }) => {
  requireAdmin(actor)
  if (userId === actor.userId && (patch.isServerAdmin === false || patch.disabled)) throw invalid('self_lockout', 'You cannot remove your own admin access')
  const user = await db.user.findUnique({ where: { id: userId } })
  if (!user) throw notFound('user', userId)
  await db.user.update({
    where: { id: userId },
    data: { ...(patch.isServerAdmin !== undefined ? { isServerAdmin: patch.isServerAdmin } : {}), ...(patch.disabled !== undefined ? { disabledAt: patch.disabled ? new Date() : null } : {}) },
  })
  if (patch.disabled) await db.session.deleteMany({ where: { userId } })
}

export const setRegistration = async (actor: AdminActor, open: boolean) => {
  requireAdmin(actor)
  await setServerSetting('registration', { open })
}

export const getSmtpSettings = async (actor: AdminActor) => {
  requireAdmin(actor)
  const smtp = await getServerSetting<{ url?: string; urlEncrypted?: string; from?: string }>('smtp')
  return { configured: Boolean(process.env.SMTP_URL || smtp?.urlEncrypted || smtp?.url), fromEnv: Boolean(process.env.SMTP_URL), from: smtp?.from ?? process.env.SMTP_FROM ?? '' }
}

export const setSmtpSettings = async (actor: AdminActor, input: { url: string; from: string }) => {
  requireAdmin(actor)
  if (input.url && !/^smtps?:\/\//.test(input.url)) throw invalid('invalid_smtp', 'Use smtp:// or smtps:// URLs', 'url')
  const current = await getServerSetting<{ url?: string; urlEncrypted?: string; from?: string }>('smtp')
  // the URL holds credentials: stored encrypted; an empty value keeps the current one
  const urlEncrypted = input.url ? encrypt(input.url) : (current?.urlEncrypted ?? (current?.url ? encrypt(current.url) : ''))
  await setServerSetting('smtp', { urlEncrypted, from: input.from })
}

/** Every chain/network with its effective endpoint and live health. */
export const chainEndpoints = async (actor: AdminActor, probe = false) => {
  requireAdmin(actor)
  const overrides = await getEndpointOverrides()
  const states = new Map((await db.chainState.findMany()).map(state => [state.id, state]))
  const rows = []
  for (const chain of CHAINS) {
    for (const network of NETWORKS) {
      const endpoint = resolveEndpoint(chain.id, network, overrides)
      const nodeBased = ['lightning', 'monero'].includes(chain.family)
      let health = null
      if (probe && endpoint && !nodeBased) health = await getScanner(chain.id, network, overrides)?.health().catch(error => ({ ok: false, tip: null, latencyMs: 0, error: (error as Error).message }))
      const state = states.get(endpointKey(chain.id, network))
      rows.push({
        chain: chain.id,
        name: chain.networks[network].label,
        family: chain.family,
        network,
        nodeBased,
        endpoint: endpoint?.url ?? null,
        backend: endpoint?.backend ?? null,
        overridden: Boolean(overrides[endpointKey(chain.id, network)]?.url),
        health: health ? { ...health, tip: health.tip?.toString() ?? null } : null,
        lastSyncAt: state?.lastSyncAt ?? null,
        lastBlock: state?.lastBlock?.toString() ?? null,
        healthy: state?.healthy ?? null,
        error: state?.error ?? '',
      })
    }
  }
  return rows
}

export const setChainEndpoint = async (actor: AdminActor, chain: string, network: 'mainnet' | 'testnet', config: EndpointConfig | null) => {
  requireAdmin(actor)
  if (config && !/^https?:\/\//.test(config.url)) throw invalid('invalid_url', 'Endpoints must be http(s) URLs', 'url')
  const stored = (await getServerSetting<Record<string, EndpointConfig & { apiKeyEncrypted?: string }>>('rpc')) ?? {}
  const key = endpointKey(chain, network)
  if (config?.url) {
    // provider keys are encrypted at rest; editing without a new key keeps the previous one
    const apiKeyEncrypted = config.apiKey ? encrypt(config.apiKey) : stored[key]?.apiKeyEncrypted
    stored[key] = { url: config.url, backend: config.backend, ...(apiKeyEncrypted ? { apiKeyEncrypted } : {}) }
  } else delete stored[key]
  await setServerSetting('rpc', stored)
}
