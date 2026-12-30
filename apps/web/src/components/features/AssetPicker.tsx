'use client'

import { AssetIcon, symbolOf } from '@/components/shared/crypto'
import { api } from '@/lib/trpc'
import { cn } from '@/lib/utils'

/** Chips to restrict accepted assets (empty selection = every enabled asset). */
export const AssetPicker = ({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) => {
  const assets = api.wallets.paymentAssets.useQuery()
  if (!assets.data?.length) return <div className="text-caption text-subdued">No wallet configured yet in this mode. Add one under Wallets.</div>
  const toggle = (code: string) => onChange(value.includes(code) ? value.filter(entry => entry !== code) : [...value, code])
  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" onClick={() => onChange([])} className={cn('h-7 rounded-full px-3 text-caption font-semibold', value.length === 0 ? 'bg-ink text-white' : 'bg-white text-ink shadow-[0_0_0_1px_var(--border)]')}>
        All accepted
      </button>
      {assets.data.map(asset => (
        <button
          key={asset.code}
          type="button"
          onClick={() => toggle(asset.code)}
          className={cn('inline-flex h-7 items-center gap-1.5 rounded-full pl-1 pr-2.5 text-caption font-semibold transition-shadow', value.includes(asset.code) ? 'bg-status-info-bg text-status-info-fg shadow-[0_0_0_1px_var(--info-border)]' : 'bg-white text-ink shadow-[0_0_0_1px_var(--border)] hover:shadow-[0_0_0_1px_var(--input)]')}
        >
          <AssetIcon symbol={symbolOf(asset.code)} chain={asset.chain} size={20} />
          {asset.symbol} <span className="font-normal text-subdued">{asset.chainName}</span>
        </button>
      ))}
    </div>
  )
}
