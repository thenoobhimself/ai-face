import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DEFAULT_SETTINGS, useServices, type Services, type UserSettings } from '@/services'

export const settingsKey = ['settings'] as const

export function settingsQueryOptions(services: Services) {
  return queryOptions({
    queryKey: settingsKey,
    queryFn: () => services.settings.getSettings(),
    staleTime: Infinity,
  })
}

/** Settings with defaults while loading, so consumers never handle undefined. */
export function useSettings() {
  const query = useQuery(settingsQueryOptions(useServices()))
  return { ...query, settings: query.data ?? DEFAULT_SETTINGS }
}

/** Optimistic update: the UI reacts instantly, rolls back on error. */
export function useUpdateSettings() {
  const services = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (patch: Partial<UserSettings>) => services.settings.updateSettings(patch),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: settingsKey })
      const previous = queryClient.getQueryData<UserSettings>(settingsKey)
      queryClient.setQueryData<UserSettings>(settingsKey, {
        ...DEFAULT_SETTINGS,
        ...previous,
        ...patch,
      })
      return { previous }
    },
    onError: (_err, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(settingsKey, context.previous)
    },
    onSuccess: (settings) => queryClient.setQueryData(settingsKey, settings),
  })
}
