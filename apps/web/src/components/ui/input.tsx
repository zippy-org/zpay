import * as React from 'react'

import { cn } from '@/lib/utils'

/** Shared control chrome: white field, 1px ring, blue focus halo. */
export const controlClassName =
  'w-full rounded-md bg-white text-body text-ink shadow-[0_0_0_1px_var(--input),0_1px_1px_0_rgba(0,0,0,0.04)] transition-shadow duration-100 placeholder:text-disabled hover:shadow-[0_0_0_1px_#c0c8d2,0_1px_1px_0_rgba(0,0,0,0.04)] focus-visible:outline-none focus-visible:shadow-[0_0_0_1px_var(--primary),0_0_0_4px_rgba(0,121,208,0.22)] disabled:cursor-not-allowed disabled:bg-surface-subdued disabled:text-subdued aria-[invalid=true]:shadow-[0_0_0_1px_var(--destructive)]'

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          controlClassName,
          'flex h-8 px-2.5 py-1 file:border-0 file:bg-transparent file:text-body file:font-medium file:text-ink',
          className,
        )}
        ref={ref}
        {...props}
      />
    )
  },
)
Input.displayName = 'Input'

export { Input }
