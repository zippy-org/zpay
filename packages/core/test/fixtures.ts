import { db } from '@zpay/db'
import { createStore, installLifecycle, register, setServerSetting, type Ctx } from '../src'

installLifecycle()

let counter = 0

/** Fresh user + store; returns owner contexts for live and test mode. */
export const setupStore = async (name = 'Acme') => {
  counter++
  await setServerSetting('registration', { open: true })
  const user = await register({ email: `owner${counter}-${Date.now()}@example.com`, password: 'correct horse battery', name: 'Owner' })
  const store = await createStore(user.id, { name, defaultCurrency: 'USD' })
  const owner = (livemode: boolean): Ctx => ({ storeId: store.id, livemode, actor: { type: 'user', userId: user.id, role: 'owner' } })
  return { user, store, live: owner(true), test: owner(false) }
}

/** Seeds a fresh USDT/USD rate so quotes work without network access. */
export const seedRates = async (rates: Record<string, string> = { 'USDT/USD': '1', 'BTC/USD': '100000', 'ETH/USD': '4000', 'USDC/USD': '1', 'TRX/USD': '0.25', 'SOL/USD': '180', 'USD/EUR': '0.9' }) => {
  for (const [id, rate] of Object.entries(rates)) await db.rate.upsert({ where: { id }, create: { id, rate }, update: { rate } })
}
