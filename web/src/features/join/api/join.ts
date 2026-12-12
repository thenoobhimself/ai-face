import { queryOptions, useMutation, useQuery } from '@tanstack/react-query'
import { useServices, type AcceptInvitationInput, type Services } from '@/services'

export const joinKeys = {
  invitation: (token: string) => ['join', 'invitation', token] as const,
}

export function invitationSummaryQueryOptions(services: Services, token: string) {
  return queryOptions({
    queryKey: joinKeys.invitation(token),
    queryFn: () => services.invitations.getInvitation(token),
    staleTime: 60_000,
  })
}

/** RPC get_invitation (public). */
export function useInvitationSummary(token: string) {
  return useQuery(invitationSummaryQueryOptions(useServices(), token))
}

/** RPC accept_invitation (public). */
export function useAcceptInvitation() {
  const services = useServices()
  return useMutation({
    mutationFn: (input: AcceptInvitationInput) => services.invitations.acceptInvitation(input),
  })
}

/** RPC revoke_consent (public). */
export function useRevokeConsent() {
  const services = useServices()
  return useMutation({ mutationFn: (code: string) => services.invitations.revokeConsent(code) })
}
