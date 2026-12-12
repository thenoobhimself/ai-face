import { ServiceError, type ServiceErrorCode } from '../errors'

/**
 * Supabase error -> stable ServiceError code. The backend raises its own codes as the
 * message (SQLSTATE P0001, see supabase/API.md); Auth errors carry `code`. Raw backend
 * messages never reach the UI.
 */
const CODES: Record<string, ServiceErrorCode> = {
  // RPC custom errors (API.md)
  authentication_required: 'unauthenticated',
  invalid_input: 'validation',
  invalid_or_expired_invitation: 'invitation_expired',
  member_not_found: 'not_found',
  invalid_token: 'not_found',
  // Auth (supabase-js AuthApiError.code)
  invalid_credentials: 'invalid_credentials',
  email_not_confirmed: 'email_not_confirmed',
  user_already_exists: 'email_taken',
  email_exists: 'email_taken',
  weak_password: 'validation',
  validation_failed: 'validation',
  email_address_invalid: 'validation',
  session_not_found: 'unauthenticated',
  // PostgREST: expired/invalid JWT; 23503 = profile gone (account deleted, stale JWT)
  PGRST301: 'unauthenticated',
  PGRST303: 'unauthenticated',
  '23503': 'unauthenticated',
  '42501': 'unauthenticated', // privilege denied (anon calling an owner RPC)
  '23514': 'validation',
}

interface SupabaseLikeError {
  code?: string | undefined
  message?: string | undefined
  status?: number | undefined
}

export function toServiceError(error: unknown): ServiceError {
  if (error instanceof ServiceError) return error
  const e = (error ?? {}) as SupabaseLikeError
  const code =
    (e.message !== undefined ? CODES[e.message] : undefined) ??
    (e.code !== undefined ? CODES[e.code] : undefined) ??
    (e.status === 401 ? 'unauthenticated' : 'unknown')
  return new ServiceError(code)
}

/** `{ data, error }` -> data (typed by the caller), or throws a ServiceError. */
export async function unwrap<T>(
  request: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T> {
  const { data, error } = await request
  if (error) throw toServiceError(error)
  return data as T
}
