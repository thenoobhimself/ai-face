import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { useEffect, type ReactNode } from 'react'
import { sessionKey } from '@/features/auth/api/session'
import { ServicesProvider, useServices, type Services } from '@/services'

/** Keeps the cached session in sync with the auth backend (sign-out elsewhere, expiry...). */
function AuthSync({ queryClient }: { queryClient: QueryClient }) {
  const { auth } = useServices()
  useEffect(
    () => auth.onAuthStateChange((session) => queryClient.setQueryData(sessionKey, session)),
    [auth, queryClient],
  )
  return null
}

interface AppProvidersProps {
  services: Services
  queryClient: QueryClient
  children: ReactNode
}

export function AppProviders({ services, queryClient, children }: AppProvidersProps) {
  return (
    <ServicesProvider services={services}>
      <QueryClientProvider client={queryClient}>
        <AuthSync queryClient={queryClient} />
        {children}
      </QueryClientProvider>
    </ServicesProvider>
  )
}
