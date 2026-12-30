import { db } from '@zpay/db'
import type { EndpointOverrides } from '../chains/registry'
import { decrypt } from '../lib/encryption'

export const getServerSetting = async <T>(key: string): Promise<T | null> => {
  const row = await db.serverSetting.findUnique({ where: { key } })
  return (row?.value as T | undefined) ?? null
}

export const setServerSetting = (key: string, value: unknown) =>
  db.serverSetting.upsert({ where: { key }, create: { key, value: value as object }, update: { value: value as object } })

/** RPC endpoints configured from the admin console (env vars still win). */
export const getEndpointOverrides = async (): Promise<EndpointOverrides> => {
  const stored = (await getServerSetting<Record<string, EndpointOverrides[string] & { apiKeyEncrypted?: string }>>('rpc')) ?? {}
  return Object.fromEntries(Object.entries(stored).map(([key, { apiKeyEncrypted, ...config }]) => [key, apiKeyEncrypted ? { ...config, apiKey: decrypt(apiKeyEncrypted) } : config]))
}
