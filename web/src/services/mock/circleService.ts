import { ServiceError } from '../errors'
import type { CircleService } from '../interfaces'
import { MAX_NAME_LENGTH } from '../types'
import { nowIso, readDb, requireUserId, toMember, writeDb, type MockContext } from './db'

export function createMockCircleService(ctx: MockContext): CircleService {
  return {
    async listMembers() {
      await ctx.delay()
      const db = readDb(ctx)
      const userId = requireUserId(db)
      return db.members
        .filter((m) => m.ownerId === userId)
        .map(toMember)
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'))
    },

    async renameMember(memberId, displayName) {
      await ctx.delay()
      const name = displayName.trim()
      if (name === '' || name.length > MAX_NAME_LENGTH) throw new ServiceError('validation')
      const db = readDb(ctx)
      const userId = requireUserId(db)
      const member = db.members.find((m) => m.id === memberId && m.ownerId === userId)
      if (!member) throw new ServiceError('not_found')
      member.displayName = name
      writeDb(ctx, db)
      return toMember(member)
    },

    async revokeMember(memberId) {
      await ctx.delay()
      const db = readDb(ctx)
      const userId = requireUserId(db)
      const exists = db.members.some((m) => m.id === memberId && m.ownerId === userId)
      if (!exists) throw new ServiceError('not_found')
      db.members = db.members.filter((m) => m.id !== memberId)
      const revokedAt = nowIso(ctx)
      for (const c of db.consents) {
        if (c.memberId === memberId && c.revokedAt === null) c.revokedAt = revokedAt
      }
      writeDb(ctx, db)
    },
  }
}
