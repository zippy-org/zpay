import * as React from 'react'

import { cn } from '@/lib/utils'
import { controlClassName } from './input'

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<'textarea'>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        controlClassName,
        'flex min-h-[72px] px-2.5 py-1.5',
        className,
      )}
      ref={ref}
      {...props}
    />
  )
})
Textarea.displayName = 'Textarea'

export { Textarea }
