import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded border px-1.5 text-caption font-medium [&_svg]:size-3',
  {
    variants: {
      variant: {
        default:
          'border-status-info-border bg-status-info-bg text-status-info-fg',
        info: 'border-status-info-border bg-status-info-bg text-status-info-fg',
        success:
          'border-status-success-border bg-status-success-bg text-status-success-fg',
        warning:
          'border-status-warning-border bg-status-warning-bg text-status-warning-fg',
        destructive:
          'border-status-danger-border bg-status-danger-bg text-status-danger-fg',
        secondary:
          'border-status-neutral-border bg-status-neutral-bg text-status-neutral-fg',
        neutral:
          'border-status-neutral-border bg-status-neutral-bg text-status-neutral-fg',
        outline: 'border-border-strong bg-white text-secondary-text',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
