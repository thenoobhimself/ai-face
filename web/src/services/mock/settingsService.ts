import { ServiceError } from '../errors'
import type { SettingsService } from '../interfaces'
import { DEFAULT_SETTINGS, isValidSettings, type UserSettings } from '../types'
import { readDb, requireUserId, writeDb, type MockContext } from './db'

function validate(s: UserSettings): void {
  if (!isValidSettings(s)) throw new ServiceError('validation')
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
