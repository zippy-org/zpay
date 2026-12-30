import { cn } from '@/lib/utils'
import { ReactNode } from 'react'

type Props = {
  children: ReactNode
  aside: ReactNode
  className?: string
}

/** Two-column detail page: main column + 280px "Details" rail (Stripe object pages). */
export const DetailLayout: React.FC<Props> = ({ children, aside, className }) => (
  <div
    className={cn(
      'grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_280px]',
      className,
    )}
  >
    <div className="min-w-0">{children}</div>
    <aside className="min-w-0">{aside}</aside>
  </div>
)
