import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryBackend } from '@/shared/lib/storage'
import { DEMO_CREDENTIALS } from '../demo'
import type { Services } from '../interfaces'
import { INVITATION_TTL_MS, type AcceptInvitationInput } from '../types'
import { createMockServices } from './index'

const HOUR = 60 * 60 * 1000
const photos = () => [new Blob(['a']), new Blob(['b']), new Blob(['c'])]

describe('mock InvitationService (create/get/accept_invitation, revoke_consent)', () => {
  let now: number
  let services: Services

  const accept = (token: string, extra: Partial<AcceptInvitationInput> = {}) =>
    services.invitations.acceptInvitation({
      token,
      displayName: 'Nour',
      relationship: 'friend',
      consentVersion: 'v1',
      photos: photos(),
      ...extra,
    })

  beforeEach(async () => {
    now = Date.parse('2026-12-12T10:00:00Z')
    services = createMockServices({
      backend: createMemoryBackend(),
      latencyMs: 0,
      now: () => now,
    })
    await services.auth.signIn(DEMO_CREDENTIALS)
  })

  it('requires a session to create an invitation', async () => {
    await services.auth.signOut()
    await expect(services.invitations.createInvitation()).rejects.toMatchObject({
      code: 'unauthenticated',
    })
  })

  it('creates a 48h single-use invitation and enrolls the guest once', async () => {
    const inv = await services.invitations.createInvitation()
    expect(Date.parse(inv.expiresAt) - Date.parse(inv.createdAt)).toBe(INVITATION_TTL_MS)
    expect(inv.token.length).toBeGreaterThanOrEqual(40)

    // Guest side: no session needed.
    await services.auth.signOut()
    const summary = await services.invitations.getInvitation(inv.token)
    expect(summary).toMatchObject({ status: 'pending', inviterName: 'Utilisateur' })

    const { memberId, revokeCode } = await accept(inv.token)
    expect(revokeCode).toBeTruthy()
    await expect(accept(inv.token)).rejects.toMatchObject({ code: 'invitation_used' })
    expect((await services.invitations.getInvitation(inv.token)).status).toBe('accepted')

    await services.auth.signIn(DEMO_CREDENTIALS)
    const members = await services.circle.listMembers()
    expect(members.find((m) => m.id === memberId)).toMatchObject({
      displayName: 'Nour',
      photoCount: 3,
    })
  })

  it('rejects an expired invitation', async () => {
    const inv = await services.invitations.createInvitation()
    now += 48 * HOUR
    expect((await services.invitations.getInvitation(inv.token)).status).toBe('expired')
    await expect(accept(inv.token)).rejects.toMatchObject({ code: 'invitation_expired' })
  })

  it('validates name, relationship and photo count (3-5)', async () => {
    const inv = await services.invitations.createInvitation()
    await expect(accept(inv.token, { displayName: '  ' })).rejects.toMatchObject({
      code: 'validation',
    })
    await expect(accept(inv.token, { photos: [new Blob(['a'])] })).rejects.toMatchObject({
      code: 'validation',
    })
    await expect(accept('unknown-token')).rejects.toMatchObject({ code: 'not_found' })
  })

  it('revoke_consent removes the member and cannot be replayed', async () => {
    const inv = await services.invitations.createInvitation()
    const { memberId, revokeCode } = await accept(inv.token)

    await services.invitations.revokeConsent(revokeCode)
    expect((await services.circle.listMembers()).some((m) => m.id === memberId)).toBe(false)
    await expect(services.invitations.revokeConsent(revokeCode)).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('never stores photos', async () => {
    const backend = createMemoryBackend()
    const s = createMockServices({ backend, latencyMs: 0, now: () => now })
    await s.auth.signIn(DEMO_CREDENTIALS)
    const inv = await s.invitations.createInvitation()
    await s.invitations.acceptInvitation({
      token: inv.token,
      displayName: 'Nour',
      relationship: 'friend',
      consentVersion: 'v1',
      photos: [new Blob(['PHOTO-BYTES']), new Blob(['PHOTO-BYTES']), new Blob(['PHOTO-BYTES'])],
    })
    expect(backend.getItem('faceconnect.mock.db.v1')).not.toContain('PHOTO')
  })
})
