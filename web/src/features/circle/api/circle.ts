import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useServices, type CircleMember, type MemberUpdate, type Services } from '@/services'

export const circleKeys = {
  all: ['circle'] as const,
  members: () => [...circleKeys.all, 'members'] as const,
}

export function circleMembersQueryOptions(services: Services) {
  return queryOptions({
    queryKey: circleKeys.members(),
    queryFn: () => services.circle.listMembers(),
  })
}

export function useCircleMembers() {
  return useQuery(circleMembersQueryOptions(useServices()))
}

export function useRenameMember() {
  const services = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ memberId, displayName }: { memberId: string; displayName: string }) =>
      services.circle.renameMember(memberId, displayName),
    onSuccess: (updated) => {
      queryClient.setQueryData<CircleMember[]>(circleKeys.members(), (list) =>
        list?.map((m) => (m.id === updated.id ? updated : m)),
      )
      void queryClient.invalidateQueries({ queryKey: circleKeys.members() })
    },
  })
}

/** Name, relationship, memo notes. Updates the cached list, then refetches. */
export function useUpdateMember() {
  const services = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ memberId, patch }: { memberId: string; patch: MemberUpdate }) =>
      services.circle.updateMember(memberId, patch),
    onSuccess: (updated) => {
      queryClient.setQueryData<CircleMember[]>(circleKeys.members(), (list) =>
        list?.map((m) => (m.id === updated.id ? updated : m)),
      )
      void queryClient.invalidateQueries({ queryKey: circleKeys.members() })
    },
  })
}

/** RPC revoke_member. The member disappears from recognition immediately. */
export function useRevokeMember() {
  const services = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (memberId: string) => services.circle.revokeMember(memberId),
    onSuccess: (_void, memberId) => {
      queryClient.setQueryData<CircleMember[]>(circleKeys.members(), (list) =>
        list?.filter((m) => m.id !== memberId),
      )
      void queryClient.invalidateQueries({ queryKey: circleKeys.members() })
    },
  })
}
