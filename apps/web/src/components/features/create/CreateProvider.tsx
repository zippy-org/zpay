'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { CreateCouponDialog } from './CreateCouponDialog'
import { CreateCustomerDialog } from './CreateCustomerDialog'
import { CreateInvoiceDialog } from './CreateInvoiceDialog'
import { CreateProductDialog } from './CreateProductDialog'
import { CreateSubscriptionDialog } from './CreateSubscriptionDialog'

export type CreateKind = 'invoice' | 'product' | 'customer' | 'subscription' | 'coupon'
/** onCreated: stay on the current page and hand the created object back (e.g. builders). */
type Options = { customerId?: string; customerEmail?: string; onCreated?: (object: { id: string; prices?: Array<{ id: string }> }) => void }

const Context = createContext<{ open: (kind: CreateKind, options?: Options) => void }>({ open: () => undefined })

export const useCreate = () => useContext(Context)

export const CreateProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<{ kind: CreateKind | null; options: Options }>({ kind: null, options: {} })
  const close = (open: boolean) => !open && setState({ kind: null, options: {} })
  return (
    <Context.Provider value={{ open: (kind, options = {}) => setState({ kind, options }) }}>
      {children}
      <CreateInvoiceDialog open={state.kind === 'invoice'} onOpenChange={close} defaults={state.options} />
      <CreateProductDialog open={state.kind === 'product'} onOpenChange={close} onCreated={state.options.onCreated} />
      <CreateCustomerDialog open={state.kind === 'customer'} onOpenChange={close} />
      <CreateSubscriptionDialog open={state.kind === 'subscription'} onOpenChange={close} defaults={state.options} />
      <CreateCouponDialog open={state.kind === 'coupon'} onOpenChange={close} />
    </Context.Provider>
  )
}
