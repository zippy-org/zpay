'use client'

/* eslint-disable @next/next/no-img-element */
import { useState, type CSSProperties } from 'react'
import { CryptoPayPanel } from '../../CryptoPayPanel'
import { getCountries } from '../../countries'
import type { CheckoutLine } from '../../model'
import type { CheckoutController } from '../../useCheckout'
import { cx, Field, SelectField } from './Field'
import { BagIcon, CheckIcon, ChevronDownIcon, ImagePlaceholderIcon, LockIcon, TagIcon } from './icons'
import styles from './shopify.module.css'
import { PoweredBy } from '@/components/shared/PoweredBy'

const Thumb = ({ line, className, children }: { line: Pick<CheckoutLine, 'image' | 'name'> | undefined; className?: string; children?: React.ReactNode }) => (
  <div className={className ?? styles.thumb}>
    {line?.image ? (
      <img className={styles.thumbImg} src={line.image} alt={line.name} />
    ) : (
      <div className={styles.thumbPlaceholder}>
        <ImagePlaceholderIcon />
      </div>
    )}
    {children}
  </div>
)

const OrderSummary = ({ controller }: { controller: CheckoutController }) => {
  const { t, money, lines, totals, promo, recurring } = controller
  const [code, setCode] = useState('')
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0)
  const config = controller.view!.theme.config
  const showImages = config.layout.showLineItemImages
  return (
    <div>
      <div className={styles.lines}>
        {lines.map(line => (
          <div key={line.id} className={styles.line}>
            {showImages ? (
              <Thumb line={line}>
                <span className={styles.qty}>{line.quantity}</span>
              </Thumb>
            ) : null}
            <div className={styles.lineInfo}>
              <p className={styles.lineName}>
                {line.name}
                {!showImages && line.quantity > 1 ? ` × ${line.quantity}` : ''}
              </p>
              {line.description ? <p className={styles.lineMeta}>{line.description}</p> : null}
              {line.recurring ? <p className={styles.lineMeta}>{t.everyInterval(line.recurring.intervalCount, line.recurring.interval)}</p> : null}
              {line.adjustable && controller.editable ? (
                <select className={styles.qtySelect} value={line.quantity} onChange={event => controller.setQuantity(line.id, Number(event.target.value))} aria-label={t.quantity}>
                  {Array.from({ length: line.adjustable.maximum - line.adjustable.minimum + 1 }, (_, index) => line.adjustable!.minimum + index).map(value => (
                    <option key={value} value={value}>
                      {t.quantity} {value}
                    </option>
                  ))}
                </select>
              ) : null}
              {line.customAmount && controller.editable ? (
                <input className={styles.amountInput} inputMode="decimal" defaultValue={line.unitAmount ?? ''} placeholder={t.enterAmount} onBlur={event => event.target.value && controller.setCustomAmount(line.id, event.target.value.replace(',', '.'))} />
              ) : null}
            </div>
            <div className={styles.linePrice}>{line.unitAmount === null ? '—' : money(line.amount)}</div>
          </div>
        ))}
      </div>

      {promo.allowed && controller.editable ? (
        <>
          <form
            className={styles.discountForm}
            onSubmit={async event => {
              event.preventDefault()
              if (code.trim() && (await promo.apply(code.trim()))) setCode('')
            }}
          >
            <Field label={t.addPromotionCode} value={code} onChange={value => setCode(value.toUpperCase())} />
            <button type="submit" className={cx(styles.applyBtn, code.trim() && styles.applyBtnActive)} disabled={promo.pending}>
              {t.apply}
            </button>
          </form>
          {promo.error ? <p className={styles.promoError}>{promo.error}</p> : null}
        </>
      ) : null}
      {promo.applied ? (
        <div className={styles.chips}>
          <span className={styles.chip}>
            <TagIcon />
            {promo.applied}
            {controller.editable && (
              <button type="button" className={styles.chipRemove} onClick={() => promo.remove()} aria-label={t.remove}>
                ×
              </button>
            )}
          </span>
        </div>
      ) : null}

      <div className={styles.totals}>
        <div className={styles.totalRow}>
          <span>
            {t.subtotal} · {itemCount}
          </span>
          <span>{money(totals.subtotal)}</span>
        </div>
        {Number(totals.discount) > 0 ? (
          <div className={styles.totalRow}>
            <span className={styles.discountLabel}>
              {t.discount}
              {promo.applied ? (
                <span className={styles.discountCode}>
                  <TagIcon />
                  {promo.applied}
                </span>
              ) : null}
            </span>
            <span>−{money(totals.discount)}</span>
          </div>
        ) : null}
      </div>
      <div className={styles.grandTotal}>
        <span className={styles.grandTotalLabel}>{t.total}</span>
        <span className={styles.grandTotalValue}>
          <span className={styles.currency}>{controller.currency}</span>
          <span className={styles.grandTotalAmount}>{money(totals.dueToday)}</span>
        </span>
      </div>
      {recurring ? (
        <div className={styles.totalRow} style={{ marginTop: 6 }}>
          <span>{recurring.trialDays > 0 ? t.freeDays(recurring.trialDays) : t.perInterval[recurring.interval]}</span>
          <span>{money(totals.total)}</span>
        </div>
      ) : null}
      {config.content.policyHighlight ? (
        <div className={styles.policyRow}>
          <CheckIcon />
          {config.content.policyHighlight}
        </div>
      ) : null}
    </div>
  )
}

export const ShopifyCheckout = ({ controller }: { controller: CheckoutController }) => {
  const { t, contact, setContact, collect, fieldErrors, view } = controller
  const config = view!.theme.config
  const logo = config.brand.logoUrl || view!.store.logoUrl
  const [summaryOpen, setSummaryOpen] = useState(false)
  const countries = getCountries(controller.locale).map(country => ({ value: country.code, label: country.name }))
  const address = contact.address
  const setAddress = (patch: Record<string, string>) => setContact({ address: { ...address, ...patch } })
  const rootStyle = { '--accent': config.colors.accent, '--accent-text': config.colors.buttonText, background: config.colors.background === '#ffffff' ? undefined : config.colors.background } as CSSProperties
  const termsUrl = config.fields.termsUrl || view!.store.termsUrl

  return (
    <div className={cx(styles.root, config.layout.summaryPosition === 'left' && styles.summaryLeft)} style={rootStyle} lang={controller.locale}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <a href={view!.store.websiteUrl || '#'} className={styles.storeName} onClick={event => !view!.store.websiteUrl && event.preventDefault()}>
            {logo ? <img className={styles.logo} src={logo} alt={controller.storeName} /> : controller.storeName}
          </a>
          <span className={styles.bag} aria-hidden>
            <BagIcon />
          </span>
        </div>
      </header>

      <div className={styles.mobileSummary}>
        <button type="button" className={styles.summaryToggle} onClick={() => setSummaryOpen(open => !open)} aria-expanded={summaryOpen}>
          <span className={styles.summaryToggleLabel}>
            {t.orderSummary}
            <span className={cx(styles.toggleChevron, summaryOpen && styles.toggleChevronOpen)}>
              <ChevronDownIcon />
            </span>
          </span>
          <span className={styles.summaryToggleTotal}>{controller.money(controller.totals.dueToday)}</span>
        </button>
        <div className={cx(styles.summaryDrawer, summaryOpen && styles.summaryDrawerOpen)}>
          <div className={styles.summaryDrawerInner}>
            <div className={styles.summaryDrawerContent}>
              <OrderSummary controller={controller} />
            </div>
          </div>
        </div>
      </div>

      <div className={styles.layout}>
        <main className={styles.main}>
          <div className={styles.mainInner}>
            {config.content.headline || config.content.description ? (
              <div className={styles.intro}>
                {config.content.headline ? <h1 className={styles.introTitle}>{config.content.headline}</h1> : null}
                {config.content.description ? <p className={styles.introText}>{config.content.description}</p> : null}
              </div>
            ) : null}
            {controller.editable ? (
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <h2 className={styles.heading}>{t.contact}</h2>
                </div>
                <div className={styles.fields}>
                  <div onBlur={controller.saveContact}>
                    <Field label={t.email} value={contact.email} onChange={email => setContact({ email })} inputMode="email" />
                  </div>
                  {fieldErrors.email && <p className={styles.fieldError}>{fieldErrors.email}</p>}
                  {collect.name && (
                    <div onBlur={controller.saveContact}>
                      <Field label={t.name} value={contact.name} onChange={name => setContact({ name })} />
                    </div>
                  )}
                  {fieldErrors.name && <p className={styles.fieldError}>{fieldErrors.name}</p>}
                  {collect.phone && (
                    <div onBlur={controller.saveContact}>
                      <Field label={t.phone} value={contact.phone} onChange={phone => setContact({ phone })} inputMode="tel" />
                    </div>
                  )}
                </div>
              </section>
            ) : contact.email ? (
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <h2 className={styles.heading}>{t.contact}</h2>
                </div>
                <p className={styles.sectionHint}>{contact.email}</p>
              </section>
            ) : null}

            {collect.address !== 'none' && controller.editable && (
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <h2 className={styles.heading}>{collect.address === 'shipping' ? t.delivery : t.billingAddress}</h2>
                </div>
                <div className={styles.fields} onBlur={controller.saveContact}>
                  <SelectField label={t.country} value={address.country ?? ''} onChange={country => setAddress({ country })} options={[{ value: '', label: '—' }, ...countries]} />
                  <Field label={t.line1} value={address.line1 ?? ''} onChange={line1 => setAddress({ line1 })} />
                  <Field label={t.line2} value={address.line2 ?? ''} onChange={line2 => setAddress({ line2 })} />
                  <div className={styles.row}>
                    <Field label={t.postalCode} value={address.postal_code ?? ''} onChange={postal_code => setAddress({ postal_code })} />
                    <Field label={t.city} value={address.city ?? ''} onChange={city => setAddress({ city })} />
                  </div>
                </div>
                {fieldErrors.address && <p className={styles.fieldError}>{fieldErrors.address}</p>}
              </section>
            )}

            {collect.customFields.length > 0 && controller.editable && (
              <section className={styles.section}>
                <div className={styles.fields} onBlur={controller.saveContact}>
                  {collect.customFields.map(field =>
                    field.type === 'dropdown' ? (
                      <SelectField key={field.key} label={field.label} value={contact.customFields[field.key] ?? ''} onChange={value => setContact({ customFields: { ...contact.customFields, [field.key]: value } })} options={[{ value: '', label: '—' }, ...field.options.map(option => ({ value: option, label: option }))]} />
                    ) : (
                      <Field key={field.key} label={field.label} value={contact.customFields[field.key] ?? ''} onChange={value => setContact({ customFields: { ...contact.customFields, [field.key]: value } })} inputMode={field.type === 'number' ? 'numeric' : 'text'} />
                    ),
                  )}
                </div>
              </section>
            )}

            <section className={styles.section}>
              <div className={styles.sectionHead} style={{ marginBottom: 2 }}>
                <h2 className={styles.heading}>{t.payment}</h2>
              </div>
              <p className={styles.sectionHint} style={{ margin: '0 0 13px', display: 'flex', alignItems: 'center', gap: 6 }}>
                <LockIcon /> {t.paymentSecure}
              </p>
              {collect.terms && controller.editable && (
                <label className={styles.checkboxRow} style={{ marginBottom: 12 }}>
                  <span className={styles.checkboxWrap}>
                    <input type="checkbox" className={styles.checkbox} checked={controller.termsAccepted} onChange={event => controller.setTermsAccepted(event.target.checked)} />
                    <span className={styles.checkboxTick}>
                      <CheckIcon />
                    </span>
                  </span>
                  <span>
                    {t.terms(controller.storeName)}
                    {termsUrl ? (
                      <>
                        {' · '}
                        <a className={styles.textLink} href={termsUrl} target="_blank" rel="noopener noreferrer">
                          {t.termsLink}
                        </a>
                      </>
                    ) : null}
                  </span>
                </label>
              )}
              {fieldErrors.terms && <p className={styles.fieldError}>{fieldErrors.terms}</p>}
              <div className={styles.payBox}>
                <CryptoPayPanel controller={controller} variant="shopify" />
              </div>
            </section>

            {config.content.footerText ? <p className={styles.footerText}>{config.content.footerText}</p> : null}
            <footer className={styles.footer}>
              {config.checkout.showPoweredBy && view!.settings.showPoweredBy ? <PoweredBy label={t.poweredBy} /> : null}
              {termsUrl ? (
                <a href={termsUrl} target="_blank" rel="noopener noreferrer">
                  {t.terms_}
                </a>
              ) : null}
              {view!.store.privacyUrl ? (
                <a href={view!.store.privacyUrl} target="_blank" rel="noopener noreferrer">
                  {t.privacy}
                </a>
              ) : null}
              {view!.store.supportEmail ? <a href={`mailto:${view!.store.supportEmail}`}>{t.contactMerchant}</a> : null}
            </footer>
          </div>
        </main>
        <aside className={styles.summaryCol}>
          <div className={styles.summarySticky}>
            <OrderSummary controller={controller} />
          </div>
        </aside>
      </div>
    </div>
  )
}
