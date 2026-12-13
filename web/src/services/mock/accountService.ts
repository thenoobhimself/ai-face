import { randomToken } from '@/shared/lib/id'
import type { AccountService } from '../interfaces'
import { emitSession } from './authService'
import { readDb, requireUserId, writeDb, type MockContext } from './db'

export function createMockAccountService(ctx: MockContext): AccountService {
  return {
    async deleteMyAccount() {
      await ctx.delay()
      const db = readDb(ctx)
      const userId = requireUserId(db)
      db.users = db.users.filter((u) => u.id !== userId)
      db.members = db.members.filter((m) => m.ownerId !== userId)
      db.invitations = db.invitations.filter((i) => i.ownerId !== userId)
      db.consents = db.consents.filter((c) => c.ownerId !== userId)
      delete db.settings[userId]
      db.sessionUserId = null
      writeDb(ctx, db)
      emitSession(ctx, null)
    },

    async createWearerTicket() {
      await ctx.delay()
      requireUserId(readDb(ctx))
      // The AI service in local mode has no enrollment endpoint (503): mock ticket only.
      return randomToken()
    },

    async hasWearerVoice() {
      await ctx.delay()
      requireUserId(readDb(ctx))
      // No enrollment in mock mode: the wearer voice is never recorded.
      return false
    },
  }
}
