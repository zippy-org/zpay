import { cn } from '@/lib/utils'

/** "3 / 12 confirmations" progress. */
export const ConfirmationBar = ({ confirmations, required, className }: { confirmations: number; required: number; className?: string }) => {
  const goal = Math.max(required, 1)
  const ratio = Math.min(confirmations / goal, 1)
  return (
    <div className={cn('flex min-w-[110px] flex-col gap-1', className)}>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-subdued">
        <div className={cn('h-full rounded-full transition-[width] duration-500', ratio >= 1 ? 'bg-status-success-fg' : 'bg-primary')} style={{ width: `${Math.max(ratio * 100, 4)}%` }} />
      </div>
      <span className="text-caption tabular-nums text-secondary-text">
        {Math.min(confirmations, goal)} / {goal} confirmation{goal > 1 ? 's' : ''}
      </span>
    </div>
  )
}
