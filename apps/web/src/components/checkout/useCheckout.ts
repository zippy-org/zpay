'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/trpc'
import { notifyParent } from './embed'
import { resolveLocale, STRINGS, type Locale, type Strings } from './i18n'
import { formatFiat, invoiceOf, linesOf, mergeCollect, statusOf, type CheckoutLine, type CheckoutStatus, type CheckoutView, type CollectConfig, type PaymentOption, type PublicAsset, type PublicInvoice } from './model'

export type CheckoutSource = { kind: 'session'; id: string } | { kind: 'invoice'; id: string } | { kind: 'preview'; view: CheckoutView; status?: CheckoutStatus }

export type Contact = { email: string; name: string; phone: string; address: Record<string, string>; customFields: Record<string, string> }

export type CheckoutController = {
  ready: boolean
  error: string | null
  view: CheckoutView | null
  t: Strings
  locale: Locale
  status: CheckoutStatus
  currency: string
  money: (amount: string | number | null | undefined) => string
  storeName: string
  lines: CheckoutLine[]
  totals: { subtotal: string; discount: string; total: string; dueToday: string }
  isSubscription: boolean
  recurring: CheckoutLine['recurring']
  collect: CollectConfig
  contact: Contact
  setContact: (patch: Partial<Contact>) => void
  saveContact: () => Promise<void>
  termsAccepted: boolean
  setTermsAccepted: (value: boolean) => void
  promo: { allowed: boolean; applied: string | null; apply: (code: string) => Promise<boolean>; remove: () => Promise<void>; error: string | null; pending: boolean }
  setQuantity: (lineId: string, quantity: number) => void
  setCustomAmount: (lineId: string, amount: string) => void
  editable: boolean
  invoice: PublicInvoice | null
  assets: PublicAsset[]
  selectedAsset: PublicAsset | null
  option: PaymentOption | null
  selectAsset: (code: string) => Promise<void>
  clearAsset: () => void
  refreshQuote: () => Promise<void>
  secondsLeft: number | null
  quoteExpired: boolean
  pending: boolean
  fieldErrors: Record<string, string>
  formError: string | null
  simulate: (mode?: 'exact' | 'partial') => Promise<void>
  restart: () => Promise<void>
  livemode: boolean
  successUrl: string | null
  successMessage: string | null
}

const parseFieldError = (message: string): { field: string | null; message: string } => {
  const lower = message.toLowerCase()
  if (lower.includes('email')) return { field: 'email', message }
  if (lower.includes('name')) return { field: 'name', message }
  if (lower.includes('phone')) return { field: 'phone', message }
  if (lower.includes('address')) return { field: 'address', message }
  if (lower.includes('terms')) return { field: 'terms', message }
  if (lower.includes('amount')) return { field: 'amount', message }
  return { field: null, message }
}

export const useCheckout = (source: CheckoutSource): CheckoutController => {
  const isPreview = source.kind === 'preview'
  const sessionQuery = api.public.session.useQuery(
    { id: source.kind === 'session' ? source.id : '' },
    {
      enabled: source.kind === 'session',
      refetchInterval: query => {
        const data = query.state.data
        const invoice = data?.invoice
        if (!data || data.session.status !== 'open') return false
        return invoice && ['open', 'processing'].includes(invoice.status) ? 3_000 : false
      },
    },
  )
  const invoiceQuery = api.public.invoice.useQuery(
    { id: source.kind === 'invoice' ? source.id : '' },
    { enabled: source.kind === 'invoice', refetchInterval: query => (['open', 'processing', 'expired'].includes(query.state.data?.invoice.status ?? '') ? 3_000 : false) },
  )
  const utils = api.useUtils()
  const view: CheckoutView | null = source.kind === 'preview' ? source.view : source.kind === 'session' ? (sessionQuery.data ?? null) : (invoiceQuery.data ?? null)
  const queryError = source.kind === 'session' ? sessionQuery.error : source.kind === 'invoice' ? invoiceQuery.error : null

  const locale = resolveLocale(view?.kind === 'session' ? view.session.locale : view?.invoice.locale ?? 'auto')
  const t = STRINGS[locale]
  const currency = view?.kind === 'session' ? view.session.currency : (view?.invoice.currency ?? 'USD')
  const money = useCallback((amount: string | number | null | undefined) => formatFiat(amount, currency, locale), [currency, locale])

  const [contact, setContactState] = useState<Contact>({ email: '', name: '', phone: '', address: {}, customFields: {} })
  const contactLoaded = useRef(false)
  useEffect(() => {
    if (!view || contactLoaded.current) return
    contactLoaded.current = true
    if (view.kind === 'session') {
      const details = view.session.customer_details as { name?: string; phone?: string; address?: Record<string, string>; customFields?: Record<string, string> }
      setContactState({ email: view.session.customer_email ?? '', name: details.name ?? '', phone: details.phone ?? '', address: details.address ?? {}, customFields: details.customFields ?? {} })
    } else {
      setContactState(current => ({ ...current, email: view.invoice.customer_email ?? '' }))
    }
  }, [view])

  const [termsAccepted, setTermsAccepted] = useState(false)
  const [selectedCode, setSelectedCode] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [promoError, setPromoError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [])

  const setData = useCallback(
    (next: CheckoutView) => {
      if (next.kind === 'session') utils.public.session.setData({ id: next.session.id }, next)
      else utils.public.invoice.setData({ id: next.invoice.id }, next)
    },
    [utils],
  )

  const update = api.public.updateSession.useMutation({ onError: () => undefined })
  const confirm = api.public.confirmSession.useMutation({ onError: () => undefined })
  const quote = api.public.quote.useMutation({ onError: () => undefined })
  const simulateMutation = api.public.simulate.useMutation({ onError: () => undefined })

  const invoice = view ? invoiceOf(view) : null
  const status: CheckoutStatus = isPreview && source.status ? source.status : view ? statusOf(view) : 'details'
  const assets = view?.assets ?? []

  // zpay.js: keep the merchant page informed when the checkout runs in its modal
  const objectId = view ? (view.kind === 'session' ? view.session.id : view.invoice.id) : null
  useEffect(() => {
    if (isPreview || !objectId) return
    notifyParent('status', { id: objectId, status })
    if (status === 'paid') notifyParent('completed', { id: objectId, invoice: invoice?.id ?? null })
  }, [isPreview, objectId, status]) // eslint-disable-line react-hooks/exhaustive-deps
  const activeOptions = (invoice?.payment_options ?? []).filter(option => option.active)

  // follow the server's active quote (e.g. after reload) unless the customer picked another asset
  useEffect(() => {
    if (!selectedCode && activeOptions.length === 1) setSelectedCode(activeOptions[0]!.asset)
  }, [activeOptions, selectedCode])

  const option = activeOptions.find(entry => entry.asset === selectedCode) ?? null
  const selectedAsset = assets.find(asset => asset.code === selectedCode) ?? null
  const secondsLeft = option?.expires_at ? Math.max(0, Math.round(option.expires_at - now / 1000)) : null
  const quoteExpired = Boolean(option && secondsLeft === 0 && status === 'pay')

  const handleError = (error: unknown) => {
    const message = (error as Error).message ?? 'Something went wrong'
    const parsed = parseFieldError(message)
    if (parsed.field) setFieldErrors({ [parsed.field]: parsed.message })
    else setFormError(parsed.message)
  }

  const setContact = useCallback((patch: Partial<Contact>) => {
    setContactState(current => ({ ...current, ...patch }))
    setFieldErrors({})
    setFormError(null)
  }, [])

  const saveContact = useCallback(async () => {
    if (!view || view.kind !== 'session' || isPreview) return
    try {
      const next = await update.mutateAsync({ id: view.session.id, email: contact.email, name: contact.name || undefined, phone: contact.phone || undefined, address: Object.keys(contact.address).length ? contact.address : undefined, customFields: Object.keys(contact.customFields).length ? contact.customFields : undefined })
      setData(next)
    } catch (error) {
      handleError(error)
    }
  }, [view, isPreview, contact, update, setData])

  const lineUpdate = useCallback(
    async (patch: { quantities?: Record<string, number>; customAmounts?: Record<string, string> }) => {
      if (!view || view.kind !== 'session' || isPreview) return
      try {
        setData(await update.mutateAsync({ id: view.session.id, ...patch }))
      } catch (error) {
        handleError(error)
      }
    },
    [view, isPreview, update, setData],
  )

  const selectAsset = useCallback(
    async (code: string) => {
      setFormError(null)
      setFieldErrors({})
      setSelectedCode(code)
      if (!view || isPreview) return
      try {
        if (view.kind === 'session') {
          // persist contact details, lock the cart, create the invoice and quote
          const saved = await update.mutateAsync({ id: view.session.id, email: contact.email, name: contact.name || undefined, phone: contact.phone || undefined, address: Object.keys(contact.address).length ? contact.address : undefined, customFields: Object.keys(contact.customFields).length ? contact.customFields : undefined }).catch(error => {
            if (/locked|already received/i.test((error as Error).message)) return null
            throw error
          })
          if (saved) setData(saved)
          setData(await confirm.mutateAsync({ id: view.session.id, asset: code, termsAccepted }))
        } else {
          await quote.mutateAsync({ invoiceId: view.invoice.id, asset: code })
          await utils.public.invoice.invalidate({ id: view.invoice.id })
        }
      } catch (error) {
        setSelectedCode(null)
        handleError(error)
      }
    },
    [view, isPreview, contact, termsAccepted, update, confirm, quote, utils, setData],
  )

  const refreshQuote = useCallback(async () => {
    if (!invoice || !selectedCode || isPreview) return
    try {
      await quote.mutateAsync({ invoiceId: invoice.id, asset: selectedCode })
      if (view?.kind === 'session') await utils.public.session.invalidate({ id: view.session.id })
      else await utils.public.invoice.invalidate({ id: invoice.id })
    } catch (error) {
      handleError(error)
    }
  }, [invoice, selectedCode, isPreview, quote, utils, view])

  const simulate = useCallback(
    async (mode: 'exact' | 'partial' = 'exact') => {
      if (!invoice || isPreview) return
      try {
        await simulateMutation.mutateAsync({ invoiceId: invoice.id, mode })
        if (view?.kind === 'session') await utils.public.session.invalidate({ id: view.session.id })
        else await utils.public.invoice.invalidate({ id: invoice.id })
      } catch (error) {
        handleError(error)
      }
    },
    [invoice, isPreview, simulateMutation, utils, view],
  )

  const restart = useCallback(async () => {
    setSelectedCode(null)
    if (view?.kind === 'session' && !isPreview) {
      try {
        setData(await confirm.mutateAsync({ id: view.session.id, termsAccepted }))
      } catch (error) {
        handleError(error)
      }
    }
  }, [view, isPreview, confirm, termsAccepted, setData])

  const lines = useMemo(() => (view ? linesOf(view) : []), [view])
  const recurring = lines.find(line => line.recurring)?.recurring ?? null
  const isSubscription = view?.kind === 'session' ? view.session.mode === 'subscription' : view?.invoice.billing_reason?.startsWith('subscription') ?? false
  const totals = useMemo(() => {
    if (!view) return { subtotal: '0', discount: '0', total: '0', dueToday: '0' }
    if (view.kind === 'session') {
      const trial = recurring?.trialDays ?? 0
      return { subtotal: view.session.amount_subtotal ?? '0', discount: view.session.amount_discount ?? '0', total: view.session.amount_total ?? '0', dueToday: trial > 0 ? '0' : (view.session.amount_total ?? '0') }
    }
    const settled = ['paid', 'processing'].includes(view.invoice.status)
    return { subtotal: view.invoice.amount ?? '0', discount: '0', total: view.invoice.amount ?? '0', dueToday: settled ? (view.invoice.amount ?? '0') : (view.invoice.amount_remaining ?? view.invoice.amount ?? '0') }
  }, [view, recurring])

  const applyPromo = useCallback(
    async (code: string) => {
      if (!view || view.kind !== 'session' || isPreview) return false
      setPromoError(null)
      try {
        setData(await update.mutateAsync({ id: view.session.id, promotionCode: code }))
        return true
      } catch (error) {
        setPromoError((error as Error).message)
        return false
      }
    },
    [view, isPreview, update, setData],
  )
  const removePromo = useCallback(async () => {
    if (!view || view.kind !== 'session' || isPreview) return
    setData(await update.mutateAsync({ id: view.session.id, promotionCode: null }))
  }, [view, isPreview, update, setData])

  const editable = view?.kind === 'session' && status !== 'paid' && status !== 'confirming' && !(invoice && (invoice.payments ?? []).length > 0)
  const successUrl = view?.kind === 'session' ? (view.session.after_completion.type === 'redirect' ? (view.session.after_completion.url ?? view.session.success_url) : view.session.success_url) : (view?.invoice.redirect_url ?? null)
  const successMessage = (view?.kind === 'session' ? view.session.after_completion.message : null) || view?.theme.config.content.successMessage || null

  return {
    ready: Boolean(view),
    error: queryError ? (queryError.message.includes('not found') || queryError.data?.code === 'NOT_FOUND' ? t.unavailable : queryError.message) : null,
    view,
    t,
    locale,
    status,
    currency,
    money,
    storeName: view?.theme.config.brand.name || view?.store.name || '',
    lines,
    totals,
    isSubscription,
    recurring,
    collect: view ? mergeCollect(view) : { email: true, name: false, phone: false, address: 'none', terms: false, customFields: [] },
    contact,
    setContact,
    saveContact,
    termsAccepted,
    setTermsAccepted,
    promo: { allowed: view?.kind === 'session' ? view.session.allow_promotion_codes : false, applied: view?.kind === 'session' ? view.session.promotion_code : null, apply: applyPromo, remove: removePromo, error: promoError, pending: update.isPending },
    setQuantity: (lineId, quantity) => void lineUpdate({ quantities: { [lineId]: quantity } }),
    setCustomAmount: (lineId, amount) => void lineUpdate({ customAmounts: { [lineId]: amount } }),
    editable: Boolean(editable),
    invoice,
    assets,
    selectedAsset,
    option,
    selectAsset,
    clearAsset: () => setSelectedCode(null),
    refreshQuote,
    secondsLeft,
    quoteExpired,
    pending: confirm.isPending || quote.isPending || update.isPending,
    fieldErrors,
    formError,
    simulate,
    restart,
    livemode: view?.livemode ?? true,
    successUrl: successUrl || null,
    successMessage,
  }
}
