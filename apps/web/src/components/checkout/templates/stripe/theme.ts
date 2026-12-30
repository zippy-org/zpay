import type { ThemeConfig } from '../../model'
import { isDark } from '../../model'

const hexToRgb = (hex: string): [number, number, number] => {
  const value = hex.replace('#', '')
  return [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16)) as [number, number, number]
}

const rgbToHsl = ([r, g, b]: [number, number, number]): [number, number, number] => {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255]
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const lightness = (max + min) / 2
  if (max === min) return [0, 0, lightness]
  const delta = max - min
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min)
  const hue = max === rn ? (gn - bn) / delta + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / delta + 2 : (rn - gn) / delta + 4
  return [hue * 60, saturation, lightness]
}

/** Readable pay-button label on light brand colors (Stripe uses a deep shade of the hue). */
export const getAccentTextColor = (accent: string, fallback = '#ffffff'): string => {
  if (isDark(accent)) return fallback
  const [hue, saturation] = rgbToHsl(hexToRgb(accent))
  return `hsl(${hue.toFixed(1)}, ${(saturation * 28).toFixed(1)}%, 28%)`
}

/** CSS variables for the brand panel (desktop left half, mobile top). */
export const getStripeThemeVars = (config: ThemeConfig): Record<`--${string}`, string> => {
  const background = config.colors.background
  const dark = isDark(background)
  const white = background.toLowerCase() === '#ffffff'
  return {
    '--panel-bg': background,
    '--panel-text': dark ? 'rgba(255, 255, 255, 0.9)' : 'rgba(26, 26, 26, 0.9)',
    '--panel-strong': dark ? 'rgb(255, 255, 255)' : 'rgb(26, 26, 26)',
    '--panel-muted': dark ? 'rgba(255, 255, 255, 0.6)' : white ? 'rgba(26, 26, 26, 0.65)' : 'rgba(26, 26, 26, 0.71)',
    '--panel-subtle': dark ? 'rgba(255, 255, 255, 0.4)' : 'rgba(26, 26, 26, 0.36)',
    '--panel-fill': dark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(26, 26, 26, 0.05)',
    '--panel-fill-hover': dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(26, 26, 26, 0.08)',
    '--panel-border': dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(26, 26, 26, 0.1)',
    '--panel-payment-shadow': white ? 'none' : 'rgba(0, 0, 0, 0.02) 0px -15px 15px 0px',
    '--accent': config.colors.accent,
    '--accent-text': getAccentTextColor(config.colors.accent, config.colors.buttonText),
  }
}
