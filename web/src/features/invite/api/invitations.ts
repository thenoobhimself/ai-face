import { useMutation } from '@tanstack/react-query'
import { useServices } from '@/services'

/**
 * RPC create_invitation. The result (token) is kept in component state only:
 * never cached, never persisted.
 */
export function useCreateInvitation() {
  const services = useServices()
  return useMutation({ mutationFn: () => services.invitations.createInvitation() })
}
