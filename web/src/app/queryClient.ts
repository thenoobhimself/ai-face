import { QueryClient } from '@tanstack/react-query'
import { isServiceError } from '@/services'

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Business errors (not_found, expired...) won't fix themselves: no retry.
        retry: (count, error) => !(isServiceError(error) && error.code !== 'unknown') && count < 2,
      },
      mutations: { retry: false },
    },
  })
}
