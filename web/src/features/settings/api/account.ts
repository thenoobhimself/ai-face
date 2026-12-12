import { useMutation, useQueryClient } from '@tanstack/react-query'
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
