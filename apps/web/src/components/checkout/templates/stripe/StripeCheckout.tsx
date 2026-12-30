'use client'

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState, type ReactNode } from 'react'
import { CryptoPayPanel } from '../../CryptoPayPanel'
import { getCountries } from '../../countries'
import type { CheckoutController } from '../../useCheckout'
import { BackArrowIcon, CheckboxTickIcon, ChevronDownIcon, CloseIcon, ImagePlaceholderIcon, PolicyIcon, TagIcon } from './icons'
import x from './extras.module.css'
import s from './stripe.module.css'
import { getStripeThemeVars } from './theme'
import { PoweredBy } from '@/components/shared/PoweredBy'

const cx = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(' ')

const ProductImage = ({ src, className }: { src: string; className: string }) => {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [src])
  if (!src || broken)
    return (
      <div className={cx(className, s.imagePlaceholder)} aria-hidden="true">
        <ImagePlaceholderIcon />
      </div>
    )
  return <img src={src} alt="" className={className} onError={() => setBroken(true)} draggable={false} />
}

const BusinessHeader = ({ controller, detailsOpen, onToggle }: { controller: CheckoutController; detailsOpen: boolean; onToggle: () => void }) => {
  const config = controller.view!.theme.config
  const logo = config.brand.logoUrl || controller.view!.store.logoUrl
  const cancelUrl = controller.view?.kind === 'session' ? controller.view.session.cancel_url : null
  return (
    <div className={s.header}>
      <div className={s.headerInner}>
        <a href={cancelUrl ?? controller.view!.store.websiteUrl ?? '#'} className={s.businessLink} onClick={event => !cancelUrl && !controller.view!.store.websiteUrl && event.preventDefault()}>
          {cancelUrl && <BackArrowIcon className={s.backArrow} />}
          {cancelUrl && <span className={s.backLabel}>{controller.t.back}</span>}
          <span className={s.businessIdentity}>
            <div className={s.businessLogo}>{logo ? <img src={logo} alt="" className={s.businessLogoImage} draggable={false} /> : <span className={s.businessInitial}>{(controller.storeName.trim()[0] ?? '·').toUpperCase()}</span>}</div>
            <h1 className={s.businessName}>{controller.storeName}</h1>
          </span>
        </a>
        <button type="button" className={cx(s.viewDetails, detailsOpen && s.viewDetailsOpen)} onClick={onToggle} aria-expanded={detailsOpen}>
          <span className={s.viewDetailsLabel}>{detailsOpen ? controller.t.close : controller.t.details}</span>
          <ChevronDownIcon className={s.viewDetailsChevron} />
        </button>
      </div>
    </div>
  )
}

const PromotionCodeEntry = ({ controller }: { controller: CheckoutController }) => {
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const { t, promo } = controller
  if (!promo.allowed || !controller.editable) return null
  if (!open) {
    return (
      <button type="button" className={s.promoButton} onClick={() => setOpen(true)}>
        {t.addPromotionCode}
      </button>
    )
  }
  return (
    <div className={s.promoEntry}>
      <div className={s.promoField}>
        <input
          className={s.promoInput}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          placeholder={t.addPromotionCode}
          value={code}
          onChange={event => setCode(event.target.value.toUpperCase())}
          onBlur={() => !code && setOpen(false)}
          onKeyDown={async event => {
            if (event.key === 'Enter') {
              event.preventDefault()
              if (code && (await promo.apply(code))) setOpen(false)
            }
          }}
        />
        <button type="button" className={s.promoApply} disabled={!code || promo.pending} onMouseDown={event => event.preventDefault()} onClick={async () => (await promo.apply(code)) && setOpen(false)}>
          {t.apply}
        </button>
      </div>
      {promo.error ? <div className={s.promoError}>{promo.error}</div> : null}
    </div>
  )
}

const LineItems = ({ controller }: { controller: CheckoutController }) => {
  const { t, money, lines } = controller
  const hasImages = lines.some(line => line.image) && controller.view!.theme.config.layout.showLineItemImages
  return (
    <div className={s.lineItems}>
      {lines.map(line => (
        <div key={line.id} className={s.lineItem}>
          {hasImages ? <ProductImage src={line.image} className={s.lineItemImage} /> : null}
          <div className={s.lineItemBody}>
            <div className={s.lineItemTop}>
              <div className={s.lineItemName}>{line.name}</div>
              <div className={s.lineItemAmount}>{line.unitAmount === null ? '—' : money(line.amount)}</div>
            </div>
            {line.description ? <div className={s.lineItemDescription}>{line.description}</div> : null}
            {line.customAmount && controller.editable ? (
              <label className={x.customAmount}>
                <span>{t.amountToPay}</span>
                <input
                  inputMode="decimal"
                  defaultValue={line.unitAmount ?? line.customAmount.preset ?? ''}
                  placeholder={line.customAmount.minimum ? t.minimum(money(line.customAmount.minimum)) : t.enterAmount}
                  onBlur={event => event.target.value && controller.setCustomAmount(line.id, event.target.value.replace(',', '.'))}
                  onKeyDown={event => event.key === 'Enter' && (event.target as HTMLInputElement).blur()}
                />
              </label>
            ) : null}
            {(line.adjustable || line.quantity > 1 || line.recurring) && (
              <div className={s.lineItemMeta}>
                <div className={s.lineItemMetaLeft}>
                  {line.recurring ? <span>{t.everyInterval(line.recurring.intervalCount, line.recurring.interval)}</span> : null}
                  {line.adjustable && controller.editable ? (
                    <label className={x.qty}>
                      {t.quantity}
                      <select value={line.quantity} onChange={event => controller.setQuantity(line.id, Number(event.target.value))}>
                        {Array.from({ length: line.adjustable.maximum - line.adjustable.minimum + 1 }, (_, index) => line.adjustable!.minimum + index).map(value => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : line.quantity > 1 ? (
                    <span>
                      {t.quantity} {line.quantity}
                    </span>
                  ) : null}
                </div>
                {line.quantity > 1 && line.unitAmount ? <span className={s.lineItemMetaRight}>{t.each(money(line.unitAmount))}</span> : null}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

const TotalRow = ({ label, sub, amount, strong }: { label: ReactNode; sub?: ReactNode; amount: ReactNode; strong?: boolean }) => (
  <div className={s.totalRow}>
    <div>
      <div className={s.totalLabel}>{label}</div>
      {sub ? <div className={s.totalSub}>{sub}</div> : null}
    </div>
    <div className={strong ? s.totalAmountStrong : s.totalAmount}>{amount}</div>
  </div>
)

const OrderTotals = ({ controller }: { controller: CheckoutController }) => {
  const { t, money, totals, promo } = controller
  const hasImages = controller.lines.some(line => line.image) && controller.view!.theme.config.layout.showLineItemImages
  return (
    <div className={cx(s.totals, hasImages && s.totalsIndented)}>
      <div className={s.subtotalSection}>
        <TotalRow label={t.subtotal} amount={money(totals.subtotal)} strong />
        {promo.applied ? (
          <div className={s.totalRow}>
            <div>
              <span className={s.discountChip}>
                <TagIcon className={s.discountTag} />
                {promo.applied}
                {controller.editable && (
                  <button type="button" aria-label={t.remove} onClick={() => promo.remove()} className={x.chipClose}>
                    <CloseIcon className={s.discountClose} />
                  </button>
                )}
              </span>
            </div>
            <div className={s.totalAmountMuted}>−{money(totals.discount)}</div>
          </div>
        ) : (
          <div className={s.promoRow}>
            <PromotionCodeEntry controller={controller} />
          </div>
        )}
      </div>
      <div className={s.totalSection}>
        <TotalRow label={controller.status === 'paid' || controller.status === 'confirming' ? t.total : controller.isSubscription ? t.totalDueToday : t.totalDue} amount={<span className={s.totalDueAmount}>{money(totals.dueToday)}</span>} />
      </div>
    </div>
  )
}

const SummaryHead = ({ controller }: { controller: CheckoutController }) => {
  const { t, money, totals, recurring, lines, view } = controller
  const config = view!.theme.config
  const first = lines[0]?.name ?? controller.storeName
  const trial = recurring?.trialDays ?? 0
  const title = config.content.headline || (trial > 0 ? t.trialOf(trial, first) : controller.isSubscription ? t.subscribeTo(first) : t.pay(controller.storeName))
  return (
    <div className={s.summaryHead}>
      <h2 className={s.summaryTitle}>{title}</h2>
      <div className={s.summaryAmountRow}>
        <span className={s.summaryAmount}>{trial > 0 ? t.freeDays(trial) : money(totals.total)}</span>
        {recurring && trial === 0 ? <span className={s.summaryInterval}>{t.perInterval[recurring.interval]}</span> : null}
      </div>
      {trial > 0 && recurring ? <div className={s.summaryTrialNote}>{t.thenAfterTrial(money(totals.total), recurring.interval)}</div> : null}
      {config.content.description ? <div className={s.summaryTrialNote}>{config.content.description}</div> : null}
    </div>
  )
}

const StripeInput = ({ value, onChange, placeholder, position = 'single', type = 'text', inputMode, invalid, onBlur, autoComplete }: { value: string; onChange: (value: string) => void; placeholder: string; position?: 'single' | 'top' | 'middle' | 'bottom' | 'bottomLeft' | 'bottomRight'; type?: string; inputMode?: 'email' | 'tel' | 'text' | 'numeric'; invalid?: boolean; onBlur?: () => void; autoComplete?: string }) => (
  <input
    className={cx(s.input, position === 'top' && s.gTop, position === 'middle' && s.gMiddle, position === 'bottom' && s.gBottom, position === 'bottomLeft' && s.gBottomLeft, position === 'bottomRight' && s.gBottomRight, invalid && x.invalid)}
    type={type}
    inputMode={inputMode}
    placeholder={placeholder}
    autoComplete={autoComplete ?? 'off'}
    spellCheck={false}
    value={value}
    onChange={event => onChange(event.target.value)}
    onBlur={onBlur}
    aria-invalid={invalid || undefined}
  />
)

const ContactSection = ({ controller }: { controller: CheckoutController }) => {
  const { t, contact, setContact, collect, fieldErrors, editable } = controller
  const countries = getCountries(controller.locale)
  if (!editable) {
    return contact.email ? (
      <section className={s.contactSection}>
        <h2 className={s.contactHeading}>{t.contactInformation}</h2>
        <div className={s.readOnly}>
          <span className={s.readOnlyLabel}>{t.email}</span>
          <span className={s.readOnlyValue}>{contact.email}</span>
        </div>
      </section>
    ) : null
  }
  const address = contact.address
  const setAddress = (patch: Record<string, string>) => setContact({ address: { ...address, ...patch } })
  return (
    <>
      <section className={s.contactSection}>
        <h2 className={s.contactHeading}>{t.contactInformation}</h2>
        <div className={s.field}>
          <div className={s.fieldLabel}>
            <span>{t.email}</span>
          </div>
          <StripeInput type="email" inputMode="email" autoComplete="email" value={contact.email} onChange={email => setContact({ email })} onBlur={controller.saveContact} placeholder="email@example.com" invalid={Boolean(fieldErrors.email)} />
          {fieldErrors.email && <div className={x.error}>{fieldErrors.email}</div>}
        </div>
        {collect.name && (
          <div className={s.fieldSpaced}>
            <div className={s.fieldLabel}>
              <span>{t.name}</span>
            </div>
            <StripeInput autoComplete="name" value={contact.name} onChange={name => setContact({ name })} onBlur={controller.saveContact} placeholder={t.name} invalid={Boolean(fieldErrors.name)} />
            {fieldErrors.name && <div className={x.error}>{fieldErrors.name}</div>}
          </div>
        )}
        {collect.phone && (
          <div className={s.fieldSpaced}>
            <div className={s.fieldLabel}>
              <span>{t.phone}</span>
            </div>
            <StripeInput type="tel" inputMode="tel" autoComplete="tel" value={contact.phone} onChange={phone => setContact({ phone })} onBlur={controller.saveContact} placeholder="+1 555 000 0000" invalid={Boolean(fieldErrors.phone)} />
          </div>
        )}
      </section>
      {collect.address !== 'none' && (
        <section className={cx(s.section, s.afterContact)}>
          <h2 className={s.sectionHeading}>{collect.address === 'shipping' ? t.shippingAddress : t.billingAddress}</h2>
          <div className={s.group}>
            <div className={cx(s.selectWrap, s.gTop)}>
              <select className={cx(s.input, s.select, s.gTop)} value={address.country ?? ''} aria-label={t.country} onChange={event => setAddress({ country: event.target.value })} onBlur={controller.saveContact}>
                <option value="">{t.country}</option>
                {countries.map(country => (
                  <option key={country.code} value={country.code}>
                    {country.name}
                  </option>
                ))}
              </select>
              <ChevronDownIcon className={s.selectArrow} />
            </div>
            <StripeInput position="middle" autoComplete="address-line1" value={address.line1 ?? ''} onChange={line1 => setAddress({ line1 })} onBlur={controller.saveContact} placeholder={t.line1} invalid={Boolean(fieldErrors.address)} />
            <StripeInput position="middle" autoComplete="address-line2" value={address.line2 ?? ''} onChange={line2 => setAddress({ line2 })} onBlur={controller.saveContact} placeholder={t.line2} />
            <div className={s.row}>
              <StripeInput position="bottomLeft" autoComplete="postal-code" value={address.postal_code ?? ''} onChange={postal_code => setAddress({ postal_code })} onBlur={controller.saveContact} placeholder={t.postalCode} />
              <StripeInput position="bottomRight" autoComplete="address-level2" value={address.city ?? ''} onChange={city => setAddress({ city })} onBlur={controller.saveContact} placeholder={t.city} />
            </div>
          </div>
          {fieldErrors.address && <div className={x.error}>{fieldErrors.address}</div>}
        </section>
      )}
      {collect.customFields.length > 0 && (
        <section className={cx(s.section, s.afterContact)}>
          {collect.customFields.map(field => (
            <div key={field.key} className={s.fieldSpaced}>
              <div className={s.fieldLabel}>
                <span>
                  {field.label}
                  {!field.required && <span className={x.optional}> (optional)</span>}
                </span>
              </div>
              {field.type === 'dropdown' ? (
                <div className={s.selectWrap}>
                  <select className={cx(s.input, s.select)} value={contact.customFields[field.key] ?? ''} onChange={event => setContact({ customFields: { ...contact.customFields, [field.key]: event.target.value } })} onBlur={controller.saveContact}>
                    <option value="" />
                    {field.options.map(option => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon className={s.selectArrow} />
                </div>
              ) : (
                <StripeInput inputMode={field.type === 'number' ? 'numeric' : 'text'} value={contact.customFields[field.key] ?? ''} onChange={value => setContact({ customFields: { ...contact.customFields, [field.key]: value } })} onBlur={controller.saveContact} placeholder={field.label} />
              )}
            </div>
          ))}
        </section>
      )}
    </>
  )
}

const TermsCheckbox = ({ controller }: { controller: CheckoutController }) => {
  const { t, collect, termsAccepted, setTermsAccepted, fieldErrors, view } = controller
  if (!collect.terms || !controller.editable) return null
  const termsUrl = view!.theme.config.fields.termsUrl || view!.store.termsUrl
  return (
    <div className={x.terms}>
      <label className={s.checkboxRow}>
        <span className={s.checkbox}>
          <input type="checkbox" className={s.checkboxInput} checked={termsAccepted} onChange={event => setTermsAccepted(event.target.checked)} />
          <span className={s.checkboxBox} />
          <CheckboxTickIcon className={cx(s.checkboxTick, termsAccepted && s.checkboxTickOn)} />
        </span>
        <span className={s.checkboxLabel}>
          {t.terms(controller.storeName)}
          {termsUrl && (
            <>
              {' · '}
              <a href={termsUrl} target="_blank" rel="noopener noreferrer" className={s.termsLink}>
                {t.termsLink}
              </a>
            </>
          )}
        </span>
      </label>
      {fieldErrors.terms && <div className={x.error}>{fieldErrors.terms}</div>}
    </div>
  )
}

export const Footer = ({ controller, className }: { controller: CheckoutController; className?: string }) => {
  const config = controller.view!.theme.config
  const store = controller.view!.store
  const showPoweredBy = config.checkout.showPoweredBy && controller.view!.settings.showPoweredBy
  return (
    <footer className={cx(s.footer, className)}>
      {showPoweredBy ? (
        <a className={s.poweredBy} href="https://github.com/zpay" target="_blank" rel="noopener noreferrer">
          <PoweredBy label={controller.t.poweredBy} nameClassName={x.wordmark} />
        </a>
      ) : (
        <span />
      )}
      {(config.fields.termsUrl || store.termsUrl || store.privacyUrl) && <span className={s.footerLinks}>
        {(config.fields.termsUrl || store.termsUrl) && (
          <a className={s.footerLink} href={config.fields.termsUrl || store.termsUrl} target="_blank" rel="noopener noreferrer">
            {controller.t.terms_}
          </a>
        )}
        {store.privacyUrl && (
          <a className={s.footerLink} href={store.privacyUrl} target="_blank" rel="noopener noreferrer">
            {controller.t.privacy}
          </a>
        )}
      </span>}
    </footer>
  )
}

export const StripeCheckout = ({ controller }: { controller: CheckoutController }) => {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const config = controller.view!.theme.config
  const vars = getStripeThemeVars(config)
  return (
    <div className={cx(s.root, config.layout.summaryPosition === 'right' && s.summaryRight)} style={vars} lang={controller.locale}>
      <div className={s.app}>
        <div className={s.overview}>
          <BusinessHeader controller={controller} detailsOpen={detailsOpen} onToggle={() => setDetailsOpen(open => !open)} />
          <div className={s.overviewBody}>
            {controller.lines.length === 1 && controller.lines[0]!.image && config.layout.showLineItemImages ? <ProductImage src={controller.lines[0]!.image} className={s.mobileProductImage} /> : null}
            <SummaryHead controller={controller} />
            <div className={s.mobileExtras}>
              <button type="button" className={s.summaryAction} onClick={() => setDetailsOpen(open => !open)} aria-expanded={detailsOpen}>
                <span>{detailsOpen ? controller.t.hideDetails : controller.t.showDetails}</span>
                <ChevronDownIcon className={cx(s.summaryActionChevron, detailsOpen && s.chevronUp)} />
              </button>
            </div>
            <div className={s.desktopDetails}>
              <div className={s.orderDetails}>
                <LineItems controller={controller} />
                <OrderTotals controller={controller} />
              </div>
            </div>
          </div>
          {detailsOpen ? (
            <>
              <div className={s.sheetBackdrop} onClick={() => setDetailsOpen(false)} />
              <div className={s.sheet}>
                <div className={s.orderDetails}>
                  <LineItems controller={controller} />
                  <OrderTotals controller={controller} />
                </div>
              </div>
            </>
          ) : null}
        </div>
        <div className={s.payment}>
          <div className={s.paymentInner}>
            <ContactSection controller={controller} />
            <section className={cx(s.paymentMethodSection, x.methodSection)}>
              <h2 className={s.sectionHeading}>{controller.t.paymentMethod}</h2>
              <TermsCheckbox controller={controller} />
              <CryptoPayPanel controller={controller} variant="stripe" />
            </section>
            {config.content.policyHighlight ? (
              <div className={s.policy}>
                <span className={s.policyButton}>
                  <PolicyIcon className={s.policyIcon} />
                  <span className={s.dottedLink}>{config.content.policyHighlight}</span>
                </span>
              </div>
            ) : null}
            {config.content.footerText && <p className={x.footerText}>{config.content.footerText}</p>}
            <p className={x.secure}>{controller.t.secure}</p>
            <Footer controller={controller} />
          </div>
        </div>
      </div>
    </div>
  )
}
