'use client'

import { useId, type ReactNode } from 'react'
import { ChevronDownIcon } from './icons'
import styles from './shopify.module.css'

const cx = (...names: Array<string | false | null | undefined>) =>
  names.filter(Boolean).join(' ')

type FieldProps = {
  label: string
  value: string
  onChange?: (value: string) => void
  icon?: ReactNode
  leadIcon?: ReactNode
  readOnly?: boolean
  inputMode?: 'text' | 'numeric' | 'email' | 'tel'
  className?: string
  /** Keeps the label floated even when empty (phone prefix fields). */
  alwaysFloat?: boolean
}

/** Shopify's floating-label text field: the label sits inside, then shrinks. */
export const Field = ({
  label,
  value,
  onChange,
  icon,
  leadIcon,
  readOnly,
  inputMode = 'text',
  className,
  alwaysFloat,
}: FieldProps) => {
  const id = useId()
  return (
    <div
      className={cx(
        styles.field,
        (value !== '' || alwaysFloat) && styles.floated,
        icon ? styles.hasIcon : null,
        leadIcon ? styles.hasLeadIcon : null,
        className,
      )}
    >
      {leadIcon ? <span className={styles.leadIcon}>{leadIcon}</span> : null}
      <input
        id={id}
        className={styles.input}
        value={value}
        readOnly={readOnly}
        onChange={event => onChange?.(event.target.value)}
        autoComplete="off"
        inputMode={inputMode}
        spellCheck={false}
        aria-label={label}
      />
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {icon ? <span className={styles.fieldIcon}>{icon}</span> : null}
    </div>
  )
}

type SelectFieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
}

export const SelectField = ({
  label,
  value,
  onChange,
  options,
}: SelectFieldProps) => {
  const id = useId()
  return (
    <div className={cx(styles.field, styles.floated)}>
      <select
        id={id}
        className={cx(styles.input, styles.select)}
        value={value}
        onChange={event => onChange(event.target.value)}
        autoComplete="off"
      >
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <span className={styles.selectChevron}>
        <ChevronDownIcon />
      </span>
    </div>
  )
}

export { cx }
