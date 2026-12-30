'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, ArrowLeft, Check, ChevronRight, Clock, Copy, ExternalLink, FlaskConical, Loader2, RefreshCw, Search, Wallet } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { AssetIcon, CHAIN_SHORT, symbolOf } from '@/components/shared/crypto'
import { api } from '@/lib/trpc'
import { MEMO_FAMILIES, type PublicAsset } from './model'
import { QrCode } from './QrCode'
import type { CheckoutController } from './useCheckout'
import { injectedEthereum, payWithInjectedWallet } from './wallet'
import s from './pay.module.css'
import { isEmbedded, notifyParent } from './embed'

const cx = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(' ')
const fade = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.18 } }

const useCopy = () => {
  const [copied, setCopied] = useState<string | null>(null)
  const copy = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value).catch(() => undefined)
    setCopied(key)
    setTimeout(() => setCopied(current => (current === key ? null : current)), 1500)
  }
  return { copied, copy }
}

const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

// ───────── Asset selector ─────────

const AssetSelector = ({ controller, featured }: { controller: CheckoutController; featured: string[] }) => {
  const { t, assets } = controller
  const [query, setQuery] = useState('')
  const [openSymbol, setOpenSymbol] = useState<string | null>(null)
  const groups = useMemo(() => {
    const map = new Map<string, PublicAsset[]>()
    for (const asset of assets) map.set(asset.symbol, [...(map.get(asset.symbol) ?? []), asset])
    const rank = (asset: PublicAsset) => {
      const index = featured.indexOf(asset.code)
      return index === -1 ? 100 : index
    }
    return [...map.entries()]
      .map(([symbol, list]) => ({ symbol, name: list[0]!.name.replace(/ \(.+\)$/, ''), list: list.sort((a, b) => rank(a) - rank(b)) }))
      .sort((a, b) => Math.min(...a.list.map(rank)) - Math.min(...b.list.map(rank)))
  }, [assets, featured])
  const normalized = query.trim().toLowerCase()
  const visible = normalized ? groups.filter(group => `${group.symbol} ${group.name} ${group.list.map(asset => asset.chainName).join(' ')}`.toLowerCase().includes(normalized)) : groups

  if (!assets.length) return <div className={s.notice}>{t.noAssets}</div>
  return (
    <div className={s.selector}>
      {assets.length > 6 && (
        <label className={s.search}>
          <Search size={15} />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder={t.searchCrypto} aria-label={t.searchCrypto} />
        </label>
      )}
      <div className={s.assetList} role="list">
        {visible.map(group => {
          const single = group.list.length === 1
          const open = openSymbol === group.symbol || (normalized !== '' && !single)
          return (
            <div key={group.symbol} className={cx(s.assetGroup, open && s.assetGroupOpen)} role="listitem">
              <button
                type="button"
                className={s.assetRow}
                disabled={controller.pending}
                onClick={() => (single ? controller.selectAsset(group.list[0]!.code) : setOpenSymbol(open ? null : group.symbol))}
              >
                <AssetIcon symbol={group.symbol} size={30} />
                <span className={s.assetText}>
                  <span className={s.assetSymbol}>{group.symbol}</span>
                  <span className={s.assetName}>{single ? `${group.name} · ${group.list[0]!.chainName}` : `${group.name} · ${t.networks(group.list.length)}`}</span>
                </span>
                {controller.pending && controller.selectedAsset?.symbol === group.symbol ? <Loader2 size={16} className={s.spin} /> : <ChevronRight size={16} className={cx(s.chevron, open && s.chevronOpen)} />}
              </button>
              {!single && open && (
                <motion.div className={s.networkGrid} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                  {group.list.map(asset => (
                    <button key={asset.code} type="button" disabled={controller.pending} className={s.networkChip} onClick={() => controller.selectAsset(asset.code)}>
                      <AssetIcon symbol={asset.symbol} chain={asset.chain} size={22} />
                      <span>{asset.chainName}</span>
                      {controller.pending && controller.selectedAsset?.code === asset.code && <Loader2 size={14} className={s.spin} />}
                    </button>
                  ))}
                </motion.div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ───────── Pay step ─────────

const PayStep = ({ controller, showTimer, showFee, browserWallets }: { controller: CheckoutController; showTimer: boolean; showFee: boolean; browserWallets: boolean }) => {
  const { t, option, selectedAsset: asset, invoice } = controller
  const { copied, copy } = useCopy()
  const [walletState, setWalletState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle')
  const [walletError, setWalletError] = useState('')
  const [hasInjected, setHasInjected] = useState(false)
  useEffect(() => setHasInjected(Boolean(injectedEthereum())), [])
  const fee = api.public.networkFee.useQuery({ chain: asset?.chain ?? '', network: asset?.network ?? 'mainnet' }, { enabled: Boolean(asset && showFee && asset.family === 'utxo'), staleTime: 60_000 })
  if (!option || !asset) return null
  const memoLabel = t.memo[asset.family] ?? 'Memo'
  const needsMemo = Boolean(option.memo) && (MEMO_FAMILIES.has(asset.family) || asset.family === 'solana')
  const paid = invoice ? Number(invoice.amount_paid) : 0
  const lightning = asset.family === 'lightning'

  const payInBrowser = async () => {
    setWalletState('busy')
    setWalletError('')
    try {
      await payWithInjectedWallet(asset, option)
      setWalletState('sent')
    } catch (error) {
      const message = (error as Error).message
      setWalletState('error')
      setWalletError(message === 'NO_WALLET' ? t.noWallet : /rejected|denied/i.test(message) ? '' : message.slice(0, 160))
    }
  }

  return (
    <motion.div {...fade} className={s.pay}>
      <div className={s.payHeader}>
        <button type="button" className={s.back} onClick={controller.clearAsset}>
          <ArrowLeft size={14} /> {t.changeCrypto}
        </button>
        {showTimer && controller.secondsLeft !== null && (
          <span className={cx(s.timer, controller.secondsLeft < 120 && s.timerUrgent)}>
            <Clock size={13} /> {controller.quoteExpired ? t.rateExpired : `${t.rateLocked} ${formatCountdown(controller.secondsLeft)}`}
          </span>
        )}
      </div>

      {paid > 0 && invoice && <div className={cx(s.notice, s.noticeWarning)}>{t.partialReceived(controller.money(invoice.amount_paid), controller.money(invoice.amount_remaining))}</div>}

      {controller.quoteExpired ? (
        <div className={s.expiredQuote}>
          <p>{t.rateExpired}</p>
          <button type="button" className={s.primary} onClick={controller.refreshQuote} disabled={controller.pending}>
            {controller.pending ? <Loader2 size={16} className={s.spin} /> : <RefreshCw size={16} />} {t.refreshRate}
          </button>
        </div>
      ) : (
        <>
          <div className={s.qrRow}>
            <div className={s.qrBox}>
              <QrCode value={option.payment_uri} size={176} badge={<AssetIcon symbol={asset.symbol} chain={asset.chain} size={30} />} />
            </div>
            <div className={s.amountBox}>
              <span className={s.label}>{t.sendExactly}</span>
              <button type="button" className={s.amount} onClick={() => copy('amount', option.amount)} title={t.copy}>
                <span>
                  {option.amount} <span className={s.amountSymbol}>{asset.symbol}</span>
                </span>
                {copied === 'amount' ? <Check size={15} className={s.ok} /> : <Copy size={15} />}
              </button>
              <span className={s.fiat}>≈ {controller.money(option.amount_fiat)}</span>
              <span className={s.networkBadge}>
                <AssetIcon symbol={asset.symbol} chain={asset.chain} size={16} /> {asset.chainName}
                {asset.family === 'tron' && !asset.native ? ' (TRC-20)' : asset.chain === 'bsc' && !asset.native ? ' (BEP-20)' : asset.family === 'evm' && !asset.native ? ' (ERC-20)' : ''}
              </span>
            </div>
          </div>

          {!lightning && (
            <div className={s.field}>
              <span className={s.label}>{t.toAddress}</span>
              <button type="button" className={s.copyField} onClick={() => copy('address', option.address)}>
                <span className={s.address}>
                  <strong>{option.address.slice(0, 6)}</strong>
                  {option.address.slice(6, -6)}
                  <strong>{option.address.slice(-6)}</strong>
                </span>
                {copied === 'address' ? <Check size={15} className={s.ok} /> : <Copy size={15} />}
              </button>
            </div>
          )}
          {lightning && (
            <div className={s.field}>
              <span className={s.label}>Lightning invoice</span>
              <button type="button" className={s.copyField} onClick={() => copy('address', option.address)}>
                <span className={s.address}>{option.address.slice(0, 28)}…</span>
                {copied === 'address' ? <Check size={15} className={s.ok} /> : <Copy size={15} />}
              </button>
            </div>
          )}

          {needsMemo && (
            <div className={s.field}>
              <span className={s.label}>{memoLabel}</span>
              <button type="button" className={cx(s.copyField, s.memoField)} onClick={() => copy('memo', option.memo!)}>
                <span className={s.address}>{option.memo}</span>
                {copied === 'memo' ? <Check size={15} className={s.ok} /> : <Copy size={15} />}
              </button>
              {asset.family !== 'solana' && (
                <span className={cx(s.notice, s.noticeDanger)}>
                  <AlertTriangle size={14} /> {t.memoWarning(memoLabel)}
                </span>
              )}
            </div>
          )}

          {!lightning && (
            <p className={s.networkWarning}>
              <AlertTriangle size={13} /> {t.onlyNetwork(asset.symbol, asset.chainName)}
            </p>
          )}

          <div className={s.actions}>
            <a className={s.secondary} href={option.payment_uri}>
              <ExternalLink size={15} /> {t.openWallet}
            </a>
            {browserWallets && asset.family === 'evm' && (hasInjected || walletState !== 'idle') && (
              <button type="button" className={s.primary} onClick={payInBrowser} disabled={walletState === 'busy' || walletState === 'sent'}>
                {walletState === 'busy' ? <Loader2 size={16} className={s.spin} /> : walletState === 'sent' ? <Check size={16} /> : <Wallet size={16} />}
                {walletState === 'sent' ? t.walletSent : t.payWithBrowserWallet}
              </button>
            )}
          </div>
          {walletError && <p className={cx(s.notice, s.noticeDanger)}>{walletError}</p>}
          {fee.data && <p className={s.fee}>{t.networkFee(`${fee.data.value} ${fee.data.unit}`)}</p>}
          <div className={s.waiting}>
            <span className={s.pulse} /> {t.waitingPayment}
          </div>
        </>
      )}
    </motion.div>
  )
}

// ───────── Confirming / success / closed ─────────

const ConfirmingStep = ({ controller }: { controller: CheckoutController }) => {
  const { t, invoice } = controller
  const payments = (invoice?.payments ?? []).filter(payment => payment.status !== 'failed' && payment.status !== 'reorged')
  return (
    <motion.div {...fade} className={s.state}>
      <div className={s.spinnerRing}>
        <Loader2 size={28} className={s.spin} />
      </div>
      <h3 className={s.stateTitle}>{t.confirming}</h3>
      <p className={s.stateBody}>{t.confirmingBody}</p>
      <ul className={s.paymentList}>
        {payments.map(payment => {
          const ratio = Math.min(1, payment.confirmations / Math.max(1, payment.required_confirmations))
          return (
            <li key={payment.id} className={s.paymentItem}>
              <span className={s.paymentLine}>
                <AssetIcon symbol={symbolOf(payment.asset)} chain={payment.chain} size={20} />
                <strong>
                  {payment.amount} {symbolOf(payment.asset)}
                </strong>
                <span className={s.muted}>{t.confirmations(Math.min(payment.confirmations, payment.required_confirmations), Math.max(1, payment.required_confirmations))}</span>
              </span>
              <span className={s.progress}>
                <motion.span className={s.progressBar} initial={{ width: 0 }} animate={{ width: `${Math.max(6, ratio * 100)}%` }} transition={{ duration: 0.6 }} />
              </span>
            </li>
          )
        })}
      </ul>
    </motion.div>
  )
}

const SuccessStep = ({ controller }: { controller: CheckoutController }) => {
  const { t, invoice } = controller
  const [seconds, setSeconds] = useState(6)
  const redirect = controller.successUrl
  useEffect(() => {
    if (!redirect || controller.view?.kind === 'invoice' && !controller.view.invoice.redirect_url) return
    const timer = setInterval(() => setSeconds(current => current - 1), 1_000)
    return () => clearInterval(timer)
  }, [redirect, controller.view])
  useEffect(() => {
    if (!redirect || seconds > 0) return
    // inside the zpay.js modal the merchant page decides where to go
    if (isEmbedded()) notifyParent('redirect', { url: redirect })
    else window.location.href = redirect
  }, [redirect, seconds])
  const payments = (invoice?.payments ?? []).filter(payment => payment.status === 'confirmed')
  return (
    <motion.div {...fade} className={s.state}>
      <motion.div className={s.successIcon} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
        <motion.svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.15, duration: 0.4 }} />
        </motion.svg>
      </motion.div>
      <h3 className={s.stateTitle}>{t.paid}</h3>
      <p className={s.stateBody}>{controller.successMessage ?? t.paidBody(controller.storeName)}</p>
      {invoice?.customer_email && <p className={s.muted}>{t.receiptSent(invoice.customer_email)}</p>}
      {payments.length > 0 && (
        <ul className={s.receipt}>
          {payments.map(payment => (
            <li key={payment.id}>
              <span>
                <AssetIcon symbol={symbolOf(payment.asset)} chain={payment.chain} size={18} /> {payment.amount} {symbolOf(payment.asset)}
              </span>
              {payment.explorer_url ? (
                <a href={payment.explorer_url} target="_blank" rel="noopener noreferrer">
                  {t.transaction} <ExternalLink size={12} />
                </a>
              ) : (
                <span className={s.muted}>{payment.simulated ? 'simulated' : CHAIN_SHORT[payment.chain]}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {redirect && (
        <a className={s.primary} href={redirect}>
          {t.returnToMerchant(controller.storeName)} {seconds > 0 && <span className={s.muted}>· {t.redirecting(seconds)}</span>}
        </a>
      )}
    </motion.div>
  )
}

const ClosedStep = ({ controller }: { controller: CheckoutController }) => {
  const { t, status, view } = controller
  const support = view?.store.supportEmail || view?.store.supportUrl
  return (
    <motion.div {...fade} className={s.state}>
      <div className={cx(s.successIcon, s.stateIconMuted)}>
        <Clock size={26} />
      </div>
      <h3 className={s.stateTitle}>{status === 'expired' ? t.expired : status === 'canceled' ? t.canceled : status === 'invalid' ? t.invalid : t.unavailable}</h3>
      {status === 'expired' && <p className={s.stateBody}>{t.expiredBody}</p>}
      {status === 'expired' && view?.kind === 'session' && view.session.status === 'open' && (
        <button type="button" className={s.primary} onClick={controller.restart} disabled={controller.pending}>
          {controller.pending ? <Loader2 size={16} className={s.spin} /> : <RefreshCw size={16} />} {t.startAgain}
        </button>
      )}
      {support && (
        <a className={s.secondary} href={view?.store.supportEmail ? `mailto:${view.store.supportEmail}` : view?.store.supportUrl}>
          {t.contactMerchant}
        </a>
      )}
    </motion.div>
  )
}

/**
 * The crypto payment experience, shared by every checkout template. Templates
 * only decide where it sits and how it looks (through CSS variables).
 */
export const CryptoPayPanel = ({ controller, variant = 'stripe' }: { controller: CheckoutController; variant?: 'stripe' | 'shopify' | 'minimal' }) => {
  const config = controller.view?.theme.config
  const featured = config?.checkout.featuredAssets ?? []
  const { status } = controller
  return (
    <div className={cx(s.panel, s[variant])}>
      {!controller.livemode && (status === 'pay' || status === 'select' || status === 'details') && (
        <div className={s.testBanner}>
          <span className={s.testText}>
            <FlaskConical size={14} />
            <span>
              <strong>{controller.t.testMode}.</strong> {controller.t.testModeBody}
            </span>
          </span>
          {status === 'pay' && (
            <span className={s.testActions}>
              <button type="button" onClick={() => controller.simulate('exact')}>
                {controller.t.simulate}
              </button>
              <button type="button" onClick={() => controller.simulate('partial')}>
                {controller.t.simulatePartial}
              </button>
            </span>
          )}
        </div>
      )}
      {controller.formError && <div className={cx(s.notice, s.noticeDanger)}>{controller.formError}</div>}
      <AnimatePresence mode="wait">
        {(status === 'select' || status === 'details' || (status === 'pay' && !controller.option)) && (
          <motion.div key="select" {...fade}>
            <AssetSelector controller={controller} featured={featured} />
          </motion.div>
        )}
        {status === 'pay' && controller.option && <PayStep key="pay" controller={controller} showTimer={config?.checkout.showRateTimer ?? true} showFee={config?.checkout.showNetworkFee ?? true} browserWallets={config?.checkout.browserWallets ?? true} />}
        {status === 'confirming' && <ConfirmingStep key="confirming" controller={controller} />}
        {status === 'paid' && <SuccessStep key="paid" controller={controller} />}
        {(status === 'expired' || status === 'canceled' || status === 'invalid' || status === 'unavailable') && <ClosedStep key="closed" controller={controller} />}
      </AnimatePresence>
    </div>
  )
}
