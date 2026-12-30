'use client'

import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FONT_IMPORTS, themeVars } from './model'
import { MinimalCheckout } from './templates/minimal/MinimalCheckout'
import { ShopifyCheckout } from './templates/shopify/ShopifyCheckout'
import { StripeCheckout } from './templates/stripe/StripeCheckout'
import { useCheckout, type CheckoutSource } from './useCheckout'

const usePrefersDark = () => {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    setDark(media.matches)
    const listener = (event: MediaQueryListEvent) => setDark(event.matches)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [])
  return dark
}

/** Picks the template of the theme and wires it to the shared checkout controller. */
export const CheckoutRenderer = ({ source }: { source: CheckoutSource }) => {
  const controller = useCheckout(source)
  const prefersDark = usePrefersDark()
  if (controller.error) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: '-apple-system, sans-serif', color: '#6a7383', textAlign: 'center' }}>
        <div>
          <p style={{ fontSize: 18, fontWeight: 600, color: '#1a1a1a', margin: '0 0 6px' }}>{controller.t.unavailable}</p>
          <p style={{ margin: 0 }}>{controller.error}</p>
        </div>
      </div>
    )
  }
  if (!controller.ready || !controller.view) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 style={{ animation: 'spin 0.9s linear infinite', color: '#a3acba' }} />
        <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
      </div>
    )
  }
  const { template, config } = controller.view.theme
  const font = FONT_IMPORTS[config.font]
  const Template = template === 'shopify' ? ShopifyCheckout : template === 'minimal' ? MinimalCheckout : StripeCheckout
  return (
    <div data-zp-dark={config.appearance === 'dark' || (config.appearance === 'auto' && prefersDark) ? 'true' : 'false'} style={{ ...themeVars(config, prefersDark), minHeight: '100vh', background: template === 'minimal' ? undefined : 'var(--zp-bg)' }}>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      {font && <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?family=${font}&display=swap`} />}
      <Template controller={controller} />
    </div>
  )
}
