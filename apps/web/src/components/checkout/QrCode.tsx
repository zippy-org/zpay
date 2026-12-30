'use client'

import QRCode from 'qrcode'
import { useEffect, useState } from 'react'

/** Crisp SVG QR code with a centred asset badge. */
export const QrCode = ({ value, size = 196, badge, dark = false }: { value: string; size?: number; badge?: React.ReactNode; dark?: boolean }) => {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let cancelled = false
    QRCode.toString(value, { type: 'svg', margin: 0, errorCorrectionLevel: badge ? 'H' : 'M', color: { dark: dark ? '#f2f4f7' : '#111111', light: '#00000000' } })
      .then(result => !cancelled && setSvg(result))
      .catch(() => setSvg(''))
    return () => {
      cancelled = true
    }
  }, [value, badge, dark])
  return (
    <div style={{ width: size, height: size, position: 'relative' }} aria-label="Payment QR code" role="img">
      {svg ? <div style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg.replace('<svg', `<svg width="${size}" height="${size}"`) }} /> : <div style={{ width: size, height: size, borderRadius: 8, background: 'var(--zp-subtle)' }} />}
      {badge && svg ? (
        <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <span style={{ padding: 4, borderRadius: 999, background: dark ? '#181b21' : '#ffffff' }}>{badge}</span>
        </span>
      ) : null}
    </div>
  )
}
