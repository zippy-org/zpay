'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { api, type RouterOutputs } from '@/lib/trpc'
import { PERMISSIONS, type Permission } from '@zpay/core/services/context'

type Me = RouterOutputs['auth']['me']
type Store = RouterOutputs['stores']['current']

const Context = createContext<{ me: Me | undefined; store: Store | undefined; livemode: boolean } | null>(null)

/** Current user, store and mode for every dashboard screen. */
export const DashboardProvider = ({ children }: { children: ReactNode }) => {
  const me = api.auth.me.useQuery(undefined, { staleTime: 60_000 })
  const store = api.stores.current.useQuery(undefined, { staleTime: 30_000 })
  return <Context.Provider value={{ me: me.data, store: store.data, livemode: store.data?.livemode ?? false }}>{children}</Context.Provider>
}

export const useDashboard = () => {
  const value = useContext(Context)
  if (!value) throw new Error('useDashboard outside DashboardProvider')
  return value
}

/** UI affordances use the exact server permission matrix (pure module, safe in the browser); the server enforces. */
export const useCan = (permission: Permission) => {
  const { store } = useDashboard()
  return Boolean(store && (PERMISSIONS[permission] as readonly string[]).includes(store.role))
}
