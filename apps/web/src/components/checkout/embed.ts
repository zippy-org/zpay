'use client'

/** Messages exchanged with zpay.js when the checkout runs inside its modal iframe. */
export const EMBED_MESSAGE = 'zpay:checkout'

export const isEmbedded = () => typeof window !== 'undefined' && window.parent !== window

export const notifyParent = (event: 'status' | 'completed' | 'redirect' | 'close', payload: Record<string, unknown> = {}) => {
  if (!isEmbedded()) return
  // The merchant page can be any origin: the payload only carries public ids and URLs.
  window.parent.postMessage({ type: EMBED_MESSAGE, event, ...payload }, '*')
}
