import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useServices, type Services, type SignInInput, type SignUpInput } from '@/services'

export const sessionKey = ['auth', 'session'] as const

/** Shared by route loaders (ensureQueryData) and components (useSession). */
export function sessionQueryOptions(services: Services) {
  return queryOptions({
    queryKey: sessionKey,
    queryFn: () => services.auth.getSession(),
    // Kept fresh by the onAuthStateChange subscription (see app/providers.tsx).
    staleTime: Infinity,
  })
}

export function useSession() {
  return useQuery(sessionQueryOptions(useServices()))
}

export function useSignIn() {
  const services = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SignInInput) => services.auth.signIn(input),
    onSuccess: (session) => {
      // Never show a previous user's cached data.
      queryClient.clear()
      queryClient.setQueryData(sessionKey, session)
    },
  })
}

export function useSignUp() {
  const services = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SignUpInput) => services.auth.signUp(input),
    onSuccess: (session) => {
      queryClient.clear()
      queryClient.setQueryData(sessionKey, session)
    },
  })
}

export function useSignOut() {
  const services = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => services.auth.signOut(),
    onSuccess: () => {
      // Drop every cached private query, keep a known "signed out" session.
      queryClient.clear()
      queryClient.setQueryData(sessionKey, null)
    },
  })
}
