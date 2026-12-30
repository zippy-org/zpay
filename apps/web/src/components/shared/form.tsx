'use client'

import type { ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

export const Field = ({ label, htmlFor, hint, error, optional, children, className, aside }: { label: ReactNode; htmlFor?: string; hint?: ReactNode; error?: string | null; optional?: boolean; children: ReactNode; className?: string; aside?: ReactNode }) => (
  <div className={cn('flex flex-col gap-1.5', className)}>
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={htmlFor} className="text-body font-semibold text-ink">
        {label}
        {optional && <span className="ml-1 font-normal text-subdued">(optional)</span>}
      </Label>
      {aside}
    </div>
    {children}
    {hint && !error && <div className="text-caption text-subdued">{hint}</div>}
    {error && <div className="text-caption text-destructive">{error}</div>}
  </div>
)

export type Option = { value: string; label: ReactNode; description?: ReactNode; disabled?: boolean }

export const SimpleSelect = ({ value, onChange, options, placeholder, className, disabled, id, emptyLabel }: { value: string | undefined; onChange: (value: string) => void; options: Option[]; placeholder?: string; className?: string; disabled?: boolean; id?: string; emptyLabel?: string }) => (
  <Select value={value} onValueChange={onChange} disabled={disabled}>
    <SelectTrigger id={id} className={cn('w-full', className)}>
      <SelectValue placeholder={placeholder ?? 'Select…'} />
    </SelectTrigger>
    <SelectContent>
      {!options.length && <div className="px-2 py-1.5 text-body text-subdued">{emptyLabel ?? 'Nothing to choose yet'}</div>}
      {options.map(option => (
        <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
)

/** Segmented control (Stripe radio pills). */
export const Segmented = <T extends string>({ value, onChange, options, className }: { value: T; onChange: (value: T) => void; options: Array<{ value: T; label: ReactNode }>; className?: string }) => (
  <div className={cn('inline-flex rounded-md bg-surface-subdued p-0.5', className)} role="radiogroup">
    {options.map(option => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={option.value === value}
        onClick={() => onChange(option.value)}
        className={cn('h-7 rounded-[5px] px-3 text-body font-semibold transition-colors', option.value === value ? 'bg-white text-ink shadow-xs' : 'text-secondary-text hover:text-ink')}
      >
        {option.label}
      </button>
    ))}
  </div>
)

/** Card-like radio option with title + description (wallet kinds, refund methods…). */
export const ChoiceCard = ({ selected, onSelect, title, description, icon, badge, disabled }: { selected: boolean; onSelect: () => void; title: ReactNode; description?: ReactNode; icon?: ReactNode; badge?: ReactNode; disabled?: boolean }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onSelect}
    className={cn(
      'flex w-full items-start gap-3 rounded-lg bg-white p-3.5 text-left transition-shadow disabled:cursor-not-allowed disabled:opacity-50',
      selected ? 'shadow-[0_0_0_2px_var(--primary)]' : 'shadow-[0_0_0_1px_var(--border)] hover:shadow-[0_0_0_1px_var(--input)]',
    )}
  >
    {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2 text-body font-semibold text-ink">
        {title}
        {badge}
      </span>
      {description && <span className="mt-0.5 block text-caption text-copy">{description}</span>}
    </span>
    <span className={cn('mt-1 h-3.5 w-3.5 shrink-0 rounded-full border', selected ? 'border-[4px] border-primary' : 'border-border-strong')} />
  </button>
)

export const FormGrid = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2', className)}>{children}</div>
