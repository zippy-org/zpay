'use client'

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

type ConfirmOptions = { title: string; description?: ReactNode; confirmLabel?: string; destructive?: boolean }

const Context = createContext<(options: ConfirmOptions) => Promise<boolean>>(async () => false)

/** `if (await confirm({ title, destructive: true })) …` — styled replacement for window.confirm. */
export const useConfirm = () => useContext(Context)

export const ConfirmProvider = ({ children }: { children: ReactNode }) => {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<(value: boolean) => void>(() => undefined)
  const confirm = useCallback(
    (next: ConfirmOptions) =>
      new Promise<boolean>(resolve => {
        resolver.current = resolve
        setOptions(next)
      }),
    [],
  )
  const settle = (value: boolean) => {
    resolver.current(value)
    setOptions(null)
  }
  return (
    <Context.Provider value={confirm}>
      {children}
      <Dialog open={Boolean(options)} onOpenChange={open => !open && settle(false)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>{options?.title}</DialogTitle>
            {options?.description && <DialogDescription>{options.description}</DialogDescription>}
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => settle(false)}>
              Cancel
            </Button>
            <Button variant={options?.destructive ? 'destructive' : 'default'} onClick={() => settle(true)} autoFocus>
              {options?.confirmLabel ?? 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Context.Provider>
  )
}
