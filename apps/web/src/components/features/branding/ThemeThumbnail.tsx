import { cn } from '@/lib/utils'

type Props = { template: string; config: { colors?: { accent?: string; background?: string }; appearance?: string; radius?: string }; className?: string }

const RADIUS: Record<string, string> = { none: '0px', small: '3px', medium: '5px', large: '9px' }

const isDarkHex = (hex: string) => {
  const value = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16) / 255)
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 0.5
}

/** Schematic miniature of a checkout theme (no iframe: cheap enough for a gallery). */
export const ThemeThumbnail = ({ template, config, className }: Props) => {
  const accent = config.colors?.accent ?? '#8544FA'
  const background = config.colors?.background ?? '#ffffff'
  const dark = config.appearance === 'dark'
  const radius = RADIUS[config.radius ?? 'medium']
  const surface = dark ? '#151821' : '#ffffff'
  const line = dark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.1)'
  const bar = (width: string, opacity = 1, onDark = dark) => <span className="block h-1.5 rounded-full" style={{ width, background: onDark ? `rgba(255,255,255,${0.35 * opacity})` : `rgba(15,23,42,${0.18 * opacity})` }} />
  const panelDark = isDarkHex(background)
  const button = <span className="mt-auto block h-3.5 w-full" style={{ background: accent, borderRadius: radius }} />
  const field = <span className="block h-3 w-full" style={{ borderRadius: radius, boxShadow: `inset 0 0 0 1px ${line}`, background: surface }} />
  return (
    <div className={cn('flex aspect-[16/10] w-full overflow-hidden', className)} style={{ background: template === 'minimal' ? background : surface }}>
      {template === 'minimal' ? (
        <div className="m-auto flex h-[78%] w-[46%] flex-col gap-1.5 p-2.5 shadow-md" style={{ background: surface, borderRadius: radius }}>
          {bar('40%')}
          {bar('70%', 2)}
          {field}
          {field}
          {button}
        </div>
      ) : (
        <>
          <div className="flex w-1/2 flex-col gap-1.5 p-3" style={{ background: template === 'stripe' ? background : surface }}>
            {bar('35%', 1, template === 'stripe' ? panelDark : dark)}
            {bar('55%', 2, template === 'stripe' ? panelDark : dark)}
            <span className="mt-2 block h-px w-full" style={{ background: line }} />
            {bar('80%', 1, template === 'stripe' ? panelDark : dark)}
            {bar('65%', 1, template === 'stripe' ? panelDark : dark)}
          </div>
          <div className="flex w-1/2 flex-col gap-1.5 p-3" style={{ background: template === 'shopify' ? background : surface, borderLeft: `1px solid ${line}` }}>
            {bar('45%', 2)}
            {field}
            {field}
            {field}
            {button}
          </div>
        </>
      )}
    </div>
  )
}
