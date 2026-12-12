import { createJsonStorage, type KeyValueBackend } from '@/shared/lib/storage'
import type { Services } from '../interfaces'
import { createMockAccountService } from './accountService'
import { createMockAuthService } from './authService'
import { createMockCircleService } from './circleService'
import type { MockContext } from './db'
import { createMockInvitationService } from './invitationService'
import { createMockSettingsService } from './settingsService'

export interface MockOptions {
  backend?: KeyValueBackend
  /** Simulated network latency, so loading states are visible in dev. */
  latencyMs?: number
  /** Injectable clock (tests: expiry). */
  now?: () => number
}

export function createMockServices(options: MockOptions = {}): Services {
  const { backend = window.localStorage, latencyMs = 250, now = Date.now } = options
  const ctx: MockContext = {
    storage: createJsonStorage(backend),
    now,
    delay: () => (latencyMs > 0 ? new Promise((r) => setTimeout(r, latencyMs)) : Promise.resolve()),
    sessionListeners: new Set(),
  }
  return {
    auth: createMockAuthService(ctx),
    circle: createMockCircleService(ctx),
    invitations: createMockInvitationService(ctx),
    settings: createMockSettingsService(ctx),
    account: createMockAccountService(ctx),
  }
}
