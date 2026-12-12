import { ServiceError } from '../errors'
import type { SettingsService } from '../interfaces'
import { DEFAULT_SETTINGS, type UserSettings } from '../types'
import { readDb, requireUserId, writeDb, type MockContext } from './db'

function validate(s: UserSettings): void {
  const okCooldown =
    Number.isInteger(s.cooldownSeconds) && s.cooldownSeconds >= 5 && s.cooldownSeconds <= 600
  if (!okCooldown || !['low', 'medium', 'high'].includes(s.sensitivity)) {
    throw new ServiceError('validation')
  }
}

export function createMockSettingsService(ctx: MockContext): SettingsService {
  return {
    async getSettings() {
      await ctx.delay()
      const db = readDb(ctx)
      const userId = requireUserId(db)
      return { ...DEFAULT_SETTINGS, ...db.settings[userId] }
    },

    async updateSettings(patch) {
      await ctx.delay()
      const db = readDb(ctx)
      const userId = requireUserId(db)
      const next: UserSettings = { ...DEFAULT_SETTINGS, ...db.settings[userId], ...patch }
      validate(next)
      db.settings[userId] = next
      writeDb(ctx, db)
      return next
    },
  }
}
