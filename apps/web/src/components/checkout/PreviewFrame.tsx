'use client'

import { Monitor, Smartphone } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import type { PreviewInput, PreviewState } from './preview'

const MESSAGE = 'zpay:checkout-preview'
const STATES: Array<{ value: PreviewState; label: string }> = [
  { value: 'select', label: 'Choose crypto' },
  { value: 'pay', label: 'Pay' },
  { value: 'confirming', label: 'Confirming' },
  { value: 'paid', label: 'Success' },
]

/**
 * Scaled iframe rendering the real checkout template at a real viewport width,
 * fed through postMessage (no network, no data leaves the dashboard).
 */
export const PreviewFrame = ({ input, className, height = 640 }: { input: Omit<PreviewInput, 'state'>; className?: string; height?: number }) => {
  const frame = useRef<HTMLIFrameElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [state, setState] = useState<PreviewState>('select')
  const [width, setWidth] = useState(800)
  const viewport = device === 'desktop' ? 1180 : 390

  const post = useCallback(() => frame.current?.contentWindow?.postMessage({ type: MESSAGE, input: { ...input, state } }, window.location.origin), [input, state])
  const postRef = useRef(post)
  postRef.current = post
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || event.data?.type !== `${MESSAGE}:ready`) return
      setReady(true)
      postRef.current()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (ready) post()
  }, [ready, post])

  useEffect(() => {
    if (!container.current) return
    const observer = new ResizeObserver(entries => setWidth(entries[0]!.contentRect.width))
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [])

  const scale = Math.min(1, width / viewport)
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md bg-surface-subdued p-0.5">
          {STATES.map(entry => (
            <button key={entry.value} type="button" onClick={() => setState(entry.value)} className={cn('h-7 rounded-[5px] px-2.5 text-caption font-semibold', state === entry.value ? 'bg-white text-ink shadow-xs' : 'text-secondary-text hover:text-ink')}>
              {entry.label}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-md bg-surface-subdued p-0.5">
          <button type="button" aria-label="Desktop preview" onClick={() => setDevice('desktop')} className={cn('flex h-7 w-8 items-center justify-center rounded-[5px]', device === 'desktop' ? 'bg-white text-ink shadow-xs' : 'text-secondary-text')}>
            <Monitor className="h-3.5 w-3.5" />
          </button>
          <button type="button" aria-label="Mobile preview" onClick={() => setDevice('mobile')} className={cn('flex h-7 w-8 items-center justify-center rounded-[5px]', device === 'mobile' ? 'bg-white text-ink shadow-xs' : 'text-secondary-text')}>
            <Smartphone className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div ref={container} className="relative w-full overflow-hidden rounded-lg bg-surface-subdued shadow-[0_0_0_1px_var(--border)]" style={{ height }}>
        <div className="absolute left-1/2 top-0 origin-top" style={{ width: viewport, height: height / scale, transform: `translateX(-50%) scale(${scale})` }}>
          <iframe ref={frame} src="/preview/checkout" title="Checkout preview" className="h-full w-full border-0 bg-white" onLoad={() => ready && post()} />
        </div>
      </div>
    </div>
  )
}
