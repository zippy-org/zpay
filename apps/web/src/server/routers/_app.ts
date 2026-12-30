import { router } from '../trpc'
import { adminRouter } from './admin'
import { authRouter } from './auth'
import { brandingRouter } from './branding'
import { catalogRouter } from './catalog'
import { checkoutRouter } from './checkout'
import { customersRouter } from './customers'
import { developersRouter } from './developers'
import { notificationsRouter } from './notifications'
import { paymentsRouter } from './payments'
import { publicRouter } from './public'
import { searchRouter } from './search'
import { storesRouter } from './stores'
import { subscriptionsRouter } from './subscriptions'
import { treasuryRouter } from './treasury'
import { walletsRouter } from './wallets'

export const appRouter = router({
  auth: authRouter,
  stores: storesRouter,
  wallets: walletsRouter,
  payments: paymentsRouter,
  checkout: checkoutRouter,
  catalog: catalogRouter,
  customers: customersRouter,
  subscriptions: subscriptionsRouter,
  treasury: treasuryRouter,
  branding: brandingRouter,
  developers: developersRouter,
  notifications: notificationsRouter,
  admin: adminRouter,
  search: searchRouter,
  public: publicRouter,
})

export type AppRouter = typeof appRouter
