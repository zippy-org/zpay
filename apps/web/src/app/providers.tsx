'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { httpBatchLink, TRPCClientError } from '@trpc/client'
import { useState, type ReactNode } from 'react'
import superjson from 'superjson'
import { Toaster, toast } from 'sonner'
import { api } from '@/lib/trpc'

// Mirror of the server-side registrations: decimals travel as strings.
superjson.registerCustom<{ toString(): string }, string>({ isApplicable: (value): value is { toString(): string } => false, serialize: value => value.toString(), deserialize: value => value }, 'decimal.js')
superjson.registerCustom<{ toString(): string }, string>({ isApplicable: (value): value is { toString(): string } => false, serialize: value => value.toString(), deserialize: value => value }, 'prisma.decimal')

export const errorMessage = (error: unknown) => (error instanceof TRPCClientError || error instanceof Error ? error.message : 'Something went wrong')

export const Providers = ({ children }: { children: ReactNode }) => {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 5_000, refetchOnWindowFocus: false, retry: (count, error) => !(error instanceof TRPCClientError && ['UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND'].includes(String(error.data?.code))) && count < 2 },
          mutations: { onError: error => toast.error(errorMessage(error)) },
        },
      }),
  )
  const [client] = useState(() => api.createClient({ links: [httpBatchLink({ url: '/api/trpc', transformer: superjson })] }))
  return (
    <api.Provider client={client} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster position="bottom-right" toastOptions={{ className: 'zp-app' }} />
      </QueryClientProvider>
    </api.Provider>
  )
}
