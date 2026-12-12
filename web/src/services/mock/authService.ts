import { randomId } from '@/shared/lib/id'
import { ServiceError } from '../errors'
import type { AuthService } from '../interfaces'
import type { Session } from '../types'
import { DEFAULT_SETTINGS } from '../types'
import { currentSession, nowIso, readDb, writeDb, type MockContext } from './db'

export function emitSession(ctx: MockContext, session: Session | null): void {
  for (const listener of ctx.sessionListeners) listener(session)
}

const normalizeEmail = (email: string) => email.trim().toLowerCase()

export function createMockAuthService(ctx: MockContext): AuthService {
  return {
    async getSession() {
      await ctx.delay()
      return currentSession(readDb(ctx))
    },

    async signIn({ email, password }) {
      await ctx.delay()
      const db = readDb(ctx)
      const user = db.users.find((u) => u.email === normalizeEmail(email))
      if (!user || user.password !== password) throw new ServiceError('invalid_credentials')
      db.sessionUserId = user.id
      writeDb(ctx, db)
      const session = currentSession(db)!
      emitSession(ctx, session)
      return session
    },

    async signUp({ email, password, displayName }) {
      await ctx.delay()
      const db = readDb(ctx)
      const normalized = normalizeEmail(email)
      if (!normalized.includes('@') || password.length < 8 || displayName.trim() === '') {
        throw new ServiceError('validation')
      }
      if (db.users.some((u) => u.email === normalized)) throw new ServiceError('email_taken')
      const id = randomId('u_')
      db.users.push({
        id,
        email: normalized,
        password,
        displayName: displayName.trim(),
        createdAt: nowIso(ctx),
      })
      db.settings[id] = { ...DEFAULT_SETTINGS }
      db.sessionUserId = id
      writeDb(ctx, db)
      const session = currentSession(db)!
      emitSession(ctx, session)
      return session
    },

    async signOut() {
      await ctx.delay()
      const db = readDb(ctx)
      db.sessionUserId = null
      writeDb(ctx, db)
      emitSession(ctx, null)
    },

    onAuthStateChange(listener) {
      ctx.sessionListeners.add(listener)
      return () => {
        ctx.sessionListeners.delete(listener)
      }
    },
  }
}
