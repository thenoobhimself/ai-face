import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { sessionKey } from '@/features/auth/api/session'
import { useServices } from '@/services'

/** RPC delete_my_account. Signs out and drops every cached query. */
export function useDeleteAccount() {
  const services = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => services.account.deleteMyAccount(),
    onSuccess: () => {
      queryClient.clear()
      queryClient.setQueryData(sessionKey, null)
    },
  })
}

export const wearerVoiceKey = ['account', 'wearerVoice'] as const

/** Whether the wearer's own voice is enrolled. Refetch after the recording dialog closes. */
export function useWearerVoice() {
  const services = useServices()
  return useQuery({
    queryKey: wearerVoiceKey,
    queryFn: () => services.account.hasWearerVoice(),
  })
}
