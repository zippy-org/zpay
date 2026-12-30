'use client'

/* eslint-disable @next/next/no-img-element */
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { CryptoPayPanel } from '../../CryptoPayPanel'
import type { CheckoutController } from '../../useCheckout'
import s from './minimal.module.css'
import { PoweredBy } from '@/components/shared/PoweredBy'

const cx = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(' ')

/** Compact centred card — great for embeds (zpay.js modal) and simple invoices. */
export const MinimalCheckout = ({ controller }: { controller: CheckoutController }) => {
  const { t, view, lines, totals, money, contact, setContact, collect, fieldErrors } = controller
  const config = view!.theme.config
  const logo = config.brand.logoUrl || view!.store.logoUrl
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const termsUrl = config.fields.termsUrl || view!.store.termsUrl
  const title = config.content.headline || (lines.length === 1 ? lines[0]!.name : t.pay(controller.storeName))
  return (
    <div className={s.page} lang={controller.locale}>
      <div className={s.card}>
        <div className={s.brand}>
          {logo ? <img src={logo} alt="" className={s.logo} /> : <span className={s.initial}>{(controller.storeName[0] ?? '·').toUpperCase()}</span>}
          <span className={s.store}>{controller.storeName}</span>
        </div>
        <div className={s.head}>
          {config.layout.showLineItemImages && lines.length === 1 && lines[0]!.image ? <img src={lines[0]!.image} alt="" className={s.productImage} /> : null}
          <p className={s.title}>{title}</p>
          <p className={s.amount}>{money(totals.dueToday)}</p>
          {controller.recurring && <p className={s.muted}>{controller.recurring.trialDays > 0 ? t.thenAfterTrial(money(totals.total), controller.recurring.interval) : t.perInterval[controller.recurring.interval]}</p>}
          {config.content.description && <p className={s.muted}>{config.content.description}</p>}
        </div>
        <button type="button" className={s.toggle} onClick={() => setOpen(value => !value)} aria-expanded={open}>
          {open ? t.hideDetails : t.showDetails}
          <ChevronDown size={14} className={cx(s.chevron, open && s.chevronOpen)} />
        </button>
        {open && (
          <div className={s.details}>
            {lines.map(line => (
              <div key={line.id} className={s.line}>
                <span>
                  {line.name}
                  {line.quantity > 1 ? ` × ${line.quantity}` : ''}
                </span>
                <span>{line.unitAmount === null ? '—' : money(line.amount)}</span>
              </div>
            ))}
            {Number(totals.discount) > 0 && (
              <div className={s.line}>
                <span>
                  {t.discount} {controller.promo.applied ? `(${controller.promo.applied})` : ''}
                </span>
                <span>−{money(totals.discount)}</span>
              </div>
            )}
            {controller.promo.allowed && controller.editable && !controller.promo.applied && (
              <form
                className={s.promo}
                onSubmit={async event => {
                  event.preventDefault()
                  if (code && (await controller.promo.apply(code))) setCode('')
                }}
              >
                <input value={code} onChange={event => setCode(event.target.value.toUpperCase())} placeholder={t.addPromotionCode} />
                <button type="submit" disabled={!code}>
                  {t.apply}
                </button>
              </form>
            )}
            {controller.promo.error && <p className={s.error}>{controller.promo.error}</p>}
          </div>
        )}
        {controller.editable && (
          <div className={s.fields} onBlur={controller.saveContact}>
            <input className={cx(s.input, fieldErrors.email && s.invalid)} type="email" placeholder={t.email} value={contact.email} onChange={event => setContact({ email: event.target.value })} />
            {fieldErrors.email && <p className={s.error}>{fieldErrors.email}</p>}
            {collect.name && <input className={s.input} placeholder={t.name} value={contact.name} onChange={event => setContact({ name: event.target.value })} />}
            {collect.phone && <input className={s.input} type="tel" placeholder={t.phone} value={contact.phone} onChange={event => setContact({ phone: event.target.value })} />}
            {collect.address !== 'none' && (
              <>
                <input className={s.input} placeholder={t.line1} value={contact.address.line1 ?? ''} onChange={event => setContact({ address: { ...contact.address, line1: event.target.value } })} />
                <div className={s.row}>
                  <input className={s.input} placeholder={t.postalCode} value={contact.address.postal_code ?? ''} onChange={event => setContact({ address: { ...contact.address, postal_code: event.target.value } })} />
                  <input className={s.input} placeholder={t.city} value={contact.address.city ?? ''} onChange={event => setContact({ address: { ...contact.address, city: event.target.value } })} />
                </div>
                <input className={s.input} placeholder={t.country} value={contact.address.country ?? ''} onChange={event => setContact({ address: { ...contact.address, country: event.target.value.toUpperCase().slice(0, 2) } })} />
              </>
            )}
            {collect.customFields.map(field =>
              field.type === 'dropdown' ? (
                <select key={field.key} className={s.input} value={contact.customFields[field.key] ?? ''} onChange={event => setContact({ customFields: { ...contact.customFields, [field.key]: event.target.value } })} aria-label={field.label}>
                  <option value="">{field.label}</option>
                  {field.options.map(option => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : (
                <input key={field.key} className={s.input} inputMode={field.type === 'number' ? 'numeric' : 'text'} placeholder={`${field.label}${field.required ? '' : ` (${t.optional})`}`} value={contact.customFields[field.key] ?? ''} onChange={event => setContact({ customFields: { ...contact.customFields, [field.key]: event.target.value } })} />
              ),
            )}
            {collect.terms && (
              <label className={s.terms}>
                <input type="checkbox" checked={controller.termsAccepted} onChange={event => controller.setTermsAccepted(event.target.checked)} />
                {termsUrl ? (
                  <a href={termsUrl} target="_blank" rel="noopener noreferrer">
                    {t.terms(controller.storeName)}
                  </a>
                ) : (
                  t.terms(controller.storeName)
                )}
              </label>
            )}
          </div>
        )}
        <CryptoPayPanel controller={controller} variant="minimal" />
        {config.content.policyHighlight && <p className={s.policy}>✓ {config.content.policyHighlight}</p>}
        {config.content.footerText && <p className={s.footerText}>{config.content.footerText}</p>}
        {config.checkout.showPoweredBy && view!.settings.showPoweredBy && (
          <p className={s.powered}>
            <PoweredBy label={t.poweredBy} />
          </p>
        )}
      </div>
    </div>
  )
}
