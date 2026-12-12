import { useSearchParams } from 'react-router'

/** Post-login destination from ?next=, restricted to same-origin paths (no open redirect). */
export function useSafeNext(fallback = '/'): string {
  const [params] = useSearchParams()
  const next = params.get('next')
  if (next?.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')) return next
  return fallback
}
