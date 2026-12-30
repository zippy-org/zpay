'use client'

import { useEffect, useState } from 'react'
import { CheckoutRenderer } from '@/components/checkout/CheckoutRenderer'
import { buildPreviewView, type PreviewInput } from '@/components/checkout/preview'

const PREVIEW_MESSAGE = 'zpay:checkout-preview'

/** Live preview frame: the editor posts a PreviewInput, the frame renders the real template. */
export default function CheckoutPreviewPage() {
  const [input, setInput] = useState<PreviewInput | null>(null)
  useEffect(() => {
    let received = false
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.data?.type !== PREVIEW_MESSAGE) return
      received = true
      setInput(event.data.input as PreviewInput)
    }
    window.addEventListener('message', onMessage)
    // The editor may mount after this frame: keep announcing until it answers.
    const announce = () => window.parent?.postMessage({ type: `${PREVIEW_MESSAGE}:ready` }, window.location.origin)
    announce()
    const timer = window.setInterval(() => (received ? window.clearInterval(timer) : announce()), 300)
    return () => (window.removeEventListener('message', onMessage), window.clearInterval(timer))
  }, [])
  if (!input) return null
  const { view, status } = buildPreviewView(input)
  return <CheckoutRenderer key={`${input.theme.template}-${input.state}`} source={{ kind: 'preview', view, status }} />
}
