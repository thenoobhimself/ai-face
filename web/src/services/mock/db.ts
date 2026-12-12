/**
 * MOCK ONLY. A tiny localStorage "database" emulating the future Supabase schema.
 * Passwords are stored in clear: acceptable only because this never leaves the
 * developer's browser and is replaced by Supabase Auth.
 */
import type { JsonStorage } from '@/shared/lib/storage'
import { ServiceError } from '../errors'
import {
  defaultSignatureColor,
  isSignatureColor,
  type CircleMember,
  type Session,
  type User,
  type UserSettings,
} from '../types'
import { DEMO_MEMBER_IDS } from '../demo'
import {
  DEMO_DISPLAY_NAME,
  DEMO_NOTES,
  DEMO_USER_ID,
  LEGACY_DEMO_DISPLAY_NAME,
  seedDb,
} from './seed'

export interface UserRecord extends User {
  password: string
}

export interface MemberRecord extends CircleMember {
  ownerId: string
}

export interface InvitationRecord {
  id: string
  token: string
  ownerId: string
  createdAt: string
  expiresAt: string
  /** 'expired' is derived at read time */
  status: 'pending' | 'accepted' | 'revoked'
  acceptedAt: string | null
}

export interface ConsentRecord {
  id: string
  ownerId: string
  memberId: string
  invitationId: string
  consentVersion: string
  grantedAt: string
  revokedAt: string | null
  revokeCode: string
}

export interface MockDb {
  version: 1
  users: UserRecord[]
  sessionUserId: string | null
  members: MemberRecord[]
  invitations: InvitationRecord[]
  consents: ConsentRecord[]
  settings: Record<string, UserSettings>
}

const DB_KEY = 'mock.db.v1'

export interface MockContext {
  storage: JsonStorage
  now: () => number
  delay: () => Promise<void>
  sessionListeners: Set<(s: Session | null) => void>
}

export function readDb(ctx: MockContext): MockDb {
  const db = ctx.storage.get<MockDb>(DB_KEY)
  if (db?.version === 1) {
    // Existing browsers keep their data (renamed circle members); only the old placeholder name changes.
    const demo = db.users.find((u) => u.id === DEMO_USER_ID)
    let changed = false
    if (demo?.displayName === LEGACY_DEMO_DISPLAY_NAME) {
      demo.displayName = DEMO_DISPLAY_NAME
      changed = true
    }
    // Demo members saved before memo notes existed get the example notes once.
    DEMO_MEMBER_IDS.forEach((id, i) => {
      const member = db.members.find((m) => m.id === id)
      if (member && member.notes === undefined) {
        member.notes = [...((DEMO_NOTES as readonly (readonly string[])[])[i] ?? [])]
        changed = true
      }
    })
    if (changed) writeDb(ctx, db)
    return db
  }
  const fresh = seedDb(new Date(ctx.now()).toISOString())
  writeDb(ctx, fresh)
  return fresh
}

export function writeDb(ctx: MockContext, db: MockDb): void {
  ctx.storage.set(DB_KEY, db)
}

export function toUser({ password: _password, ...user }: UserRecord): User {
  return user
}

export function currentSession(db: MockDb): Session | null {
  const user = db.users.find((u) => u.id === db.sessionUserId)
  return user ? { user: toUser(user) } : null
}

export function requireUserId(db: MockDb): string {
  const session = currentSession(db)
  if (!session) throw new ServiceError('unauthenticated')
  return session.user.id
}

export function toMember({ ownerId: _ownerId, ...member }: MemberRecord): CircleMember {
  // Records saved before signature colours existed get a stable default.
  const color = isSignatureColor(member.color) ? member.color : defaultSignatureColor(member.id)
  return { ...member, color }
}

export function nowIso(ctx: MockContext): string {
  return new Date(ctx.now()).toISOString()
}
