import { randomId, randomToken } from '@/shared/lib/id'
import { ServiceError } from '../errors'
import type { InvitationService } from '../interfaces'
import {
  defaultSignatureColor,
  INVITATION_TTL_MS,
  MAX_ENROLL_PHOTOS,
  MAX_NAME_LENGTH,
  MIN_ENROLL_PHOTOS,
  RELATIONSHIPS,
  type Invitation,
  type InvitationStatus,
} from '../types'
import {
  nowIso,
  readDb,
  requireUserId,
  writeDb,
  type InvitationRecord,
  type MockContext,
} from './db'

function statusOf(inv: InvitationRecord, now: number): InvitationStatus {
  if (inv.status === 'pending' && Date.parse(inv.expiresAt) <= now) return 'expired'
  return inv.status
}

function assertUsable(status: InvitationStatus): void {
  if (status === 'expired') throw new ServiceError('invitation_expired')
  if (status === 'accepted') throw new ServiceError('invitation_used')
  if (status === 'revoked') throw new ServiceError('invitation_revoked')
}

export function createMockInvitationService(ctx: MockContext): InvitationService {
  return {
    async createInvitation() {
      await ctx.delay()
      const db = readDb(ctx)
      const ownerId = requireUserId(db)
      const now = ctx.now()
      const record: InvitationRecord = {
        id: randomId('inv_'),
        token: randomToken(),
        ownerId,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + INVITATION_TTL_MS).toISOString(),
        status: 'pending',
        acceptedAt: null,
      }
      db.invitations.push(record)
      writeDb(ctx, db)
      const invitation: Invitation = {
        id: record.id,
        token: record.token,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        status: 'pending',
      }
      return invitation
    },

    async getInvitation(token) {
      await ctx.delay()
      const db = readDb(ctx)
      const inv = db.invitations.find((i) => i.token === token)
      if (!inv) throw new ServiceError('not_found')
      const owner = db.users.find((u) => u.id === inv.ownerId)
      if (!owner) throw new ServiceError('not_found')
      // Only the first name is disclosed to the guest.
      const inviterName = owner.displayName.split(' ')[0] ?? owner.displayName
      return { inviterName, expiresAt: inv.expiresAt, status: statusOf(inv, ctx.now()) }
    },

    async acceptInvitation(input) {
      await ctx.delay()
      const name = input.displayName.trim()
      if (
        name === '' ||
        name.length > MAX_NAME_LENGTH ||
        !RELATIONSHIPS.includes(input.relationship) ||
        input.consentVersion.trim() === '' ||
        input.photos.length < MIN_ENROLL_PHOTOS ||
        input.photos.length > MAX_ENROLL_PHOTOS
      ) {
        throw new ServiceError('validation')
      }

      const db = readDb(ctx)
      const inv = db.invitations.find((i) => i.token === input.token)
      if (!inv) throw new ServiceError('not_found')
      assertUsable(statusOf(inv, ctx.now()))

      // Real backend: photos -> embeddings, then the photos are discarded.
      // The mock keeps nothing but the count.
      const at = nowIso(ctx)
      const memberId = randomId('p_')
      const revokeCode = randomToken(16)
      db.members.push({
        id: memberId,
        ownerId: inv.ownerId,
        displayName: name,
        relationship: input.relationship,
        enrolledAt: at,
        photoCount: input.photos.length,
        color: defaultSignatureColor(memberId),
      })
      db.consents.push({
        id: randomId('c_'),
        ownerId: inv.ownerId,
        memberId,
        invitationId: inv.id,
        consentVersion: input.consentVersion,
        grantedAt: at,
        revokedAt: null,
        revokeCode,
      })
      inv.status = 'accepted'
      inv.acceptedAt = at
      writeDb(ctx, db)
      return { memberId, revokeCode }
    },

    async revokeConsent(revokeCode) {
      await ctx.delay()
      const db = readDb(ctx)
      const consent = db.consents.find((c) => c.revokeCode === revokeCode && c.revokedAt === null)
      if (!consent) throw new ServiceError('not_found')
      consent.revokedAt = nowIso(ctx)
      db.members = db.members.filter((m) => m.id !== consent.memberId)
      writeDb(ctx, db)
    },
  }
}
