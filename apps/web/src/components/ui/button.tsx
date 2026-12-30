import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-body font-semibold transition-[background-color,box-shadow,color] duration-100 focus-visible:outline-none focus-visible:shadow-[0_0_0_4px_rgba(0,121,208,0.25)] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover active:bg-primary-hover',
        destructive:
          'bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90',
        outline:
          'bg-white text-ink shadow-[0_0_0_1px_var(--input),0_1px_1px_0_rgba(0,0,0,0.04)] hover:bg-surface-hover hover:shadow-[0_0_0_1px_#c0c8d2,0_1px_1px_0_rgba(0,0,0,0.04)]',
        secondary:
          'bg-white text-ink shadow-[0_0_0_1px_var(--input),0_1px_1px_0_rgba(0,0,0,0.04)] hover:bg-surface-hover hover:shadow-[0_0_0_1px_#c0c8d2,0_1px_1px_0_rgba(0,0,0,0.04)]',
        ghost: 'text-ink hover:bg-surface-hover',
        link: '!h-auto !px-0 text-primary hover:text-primary-hover',
      },
      size: {
        default: 'h-7 px-2',
        sm: 'h-6 px-2 text-caption [&_svg]:size-3',
        md: 'h-8 px-3',
        lg: 'h-9 px-4',
        icon: 'h-7 w-7',
        'icon-sm': 'h-6 w-6 [&_svg]:size-3',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button'
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  },
)
Button.displayName = 'Button'

export { Button, buttonVariants }
