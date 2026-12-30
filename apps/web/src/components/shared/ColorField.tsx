'use client'

import { Input } from '@/components/ui/input'

/** Swatch (native picker) + hex text input, both editing the same #RRGGBB value. */
export const ColorField = ({ value, onChange, id }: { value: string; onChange: (value: string) => void; id?: string }) => (
  <div className="flex items-center gap-2">
    <label className="relative h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-md shadow-[0_0_0_1px_var(--input)]" style={{ background: value }}>
      <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'} onChange={event => onChange(event.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label="Pick a color" />
    </label>
    <Input id={id} className="font-ui-mono uppercase" value={value} maxLength={7} onChange={event => onChange(`#${event.target.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 6)}`)} />
  </div>
)
