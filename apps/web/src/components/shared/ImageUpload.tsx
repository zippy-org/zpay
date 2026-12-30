'use client'

import { ImagePlus, Loader2, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

/** Drop/click image uploader (stored on the ZPay server) with URL fallback. */
export const ImageUpload = ({ value, onChange, square, className }: { value: string; onChange: (value: string) => void; square?: boolean; className?: string }) => {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const upload = async (file: File) => {
    setBusy(true)
    try {
      const form = new FormData()
      form.set('file', file)
      const response = await fetch('/api/files', { method: 'POST', body: form })
      const result = (await response.json()) as { url?: string; error?: string }
      if (!response.ok || !result.url) throw new Error(result.error ?? 'Upload failed')
      onChange(result.url)
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={event => event.preventDefault()}
        onDrop={event => {
          event.preventDefault()
          const file = event.dataTransfer.files[0]
          if (file) void upload(file)
        }}
        className={cn('group flex w-full items-center justify-center overflow-hidden rounded-lg border border-dashed border-border-strong bg-surface-subdued text-subdued transition-colors hover:border-primary hover:text-primary', square ? 'aspect-square' : 'h-24')}
      >
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-caption">
            <ImagePlus className="h-5 w-5" />
            Upload
          </span>
        )}
      </button>
      {value && !busy && (
        <button type="button" aria-label="Remove image" onClick={() => onChange('')} className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-ink shadow-xs hover:bg-white">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={event => event.target.files?.[0] && upload(event.target.files[0])} />
    </div>
  )
}
