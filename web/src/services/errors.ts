/**
 * Every adapter throws ServiceError with a stable code. The UI maps codes to French
 * messages (t.errors.service[code]) and never shows raw backend messages.
 */
export type ServiceErrorCode =
  | 'unauthenticated'
  | 'invalid_credentials'
  | 'email_taken'
  | 'email_not_confirmed'
  | 'not_found'
  | 'invitation_expired'
  | 'invitation_used'
  | 'invitation_revoked'
  | 'validation'
  | 'unknown'

export class ServiceError extends Error {
  readonly code: ServiceErrorCode

  constructor(code: ServiceErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'ServiceError'
    this.code = code
  }
}

export function isServiceError(e: unknown): e is ServiceError {
  return e instanceof ServiceError
}

export function errorCode(e: unknown): ServiceErrorCode {
  return isServiceError(e) ? e.code : 'unknown'
}
