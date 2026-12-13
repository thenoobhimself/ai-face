import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { CONSENT_VERSION } from '@/features/join/lib/consent'
import { ServiceError } from '../errors'
import { defaultSignatureColor } from '../types'
import { createSupabaseServices, SUPPORTED_CONSENT_VERSION } from './index'

type Result = { data: unknown; error: unknown }
interface Call {
  kind: 'from' | 'rpc'
  name: string
  params?: unknown
  ops: [string, unknown[]][]
}

const ok = (data: unknown): Result => ({ data, error: null })
const fail = (error: object): Result => ({ data: null, error })

const USER = {
  id: 'u1',
  email: 'nadia@example.com',
  created_at: '2026-12-12T10:00:00Z',
  user_metadata: { display_name: 'Nadia' },
}

/**
 * Minimal supabase-js stand-in: every query builder method is recorded and chainable;
 * awaiting it resolves the next configured result for that table / RPC.
 */
function fakeSupabase(
  config: {
    tables?: Record<string, Result[]>
    rpc?: Record<string, Result>
    session?: boolean
    auth?: Record<string, unknown>
  } = {},
) {
  const calls: Call[] = []
  const builder = (call: Call, result: Result): unknown => {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_, prop) {
          if (prop === 'then') {
            return (resolve: (v: Result) => unknown, reject: (e: unknown) => unknown) =>
              Promise.resolve(result).then(resolve, reject)
          }
          return (...args: unknown[]) => {
            call.ops.push([String(prop), args])
            return proxy
          }
        },
      },
    )
    return proxy
  }
  const session = config.session === false ? null : { user: USER }
  const auth = {
    getSession: vi.fn(() => Promise.resolve({ data: { session } })),
    signOut: vi.fn(() => Promise.resolve({ error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    ...config.auth,
  }
  const client = {
    auth,
    from(name: string) {
      const call: Call = { kind: 'from', name, ops: [] }
      calls.push(call)
      return builder(call, config.tables?.[name]?.shift() ?? ok([]))
    },
    rpc(name: string, params?: unknown) {
      const call: Call = { kind: 'rpc', name, params, ops: [] }
      calls.push(call)
      return builder(call, config.rpc?.[name] ?? ok(null))
    },
  }
  return {
    services: createSupabaseServices(client as unknown as SupabaseClient),
    calls,
    auth,
  }
}

describe('Supabase adapter: RPCs (names and payloads from supabase/API.md)', () => {
  it('create_invitation -> token + expiry', async () => {
    const { services, calls } = fakeSupabase({
      rpc: { create_invitation: ok({ token: 'T'.repeat(43), expires_at: '2026-12-14T10:00:00Z' }) },
    })
    const inv = await services.invitations.createInvitation()
    expect(inv).toMatchObject({ token: 'T'.repeat(43), expiresAt: '2026-12-14T10:00:00Z' })
    expect(inv.status).toBe('pending')
    expect(calls[0]).toMatchObject({ kind: 'rpc', name: 'create_invitation' })
  })

  it('get_invitation: first name only; {valid:false} = expired/used/invalid', async () => {
    const valid = fakeSupabase({
      rpc: {
        get_invitation: ok({
          valid: true,
          owner_display_name: 'Nadia Ben Ali',
          expires_at: '2026-12-14T10:00:00Z',
        }),
      },
    })
    await expect(valid.services.invitations.getInvitation('tok')).resolves.toEqual({
      inviterName: 'Nadia',
      expiresAt: '2026-12-14T10:00:00Z',
      status: 'pending',
    })
    expect(valid.calls[0]?.params).toEqual({ token: 'tok' })

    const invalid = fakeSupabase({ rpc: { get_invitation: ok({ valid: false }) } })
    await expect(invalid.services.invitations.getInvitation('tok')).rejects.toMatchObject({
      code: 'invitation_expired',
    })
  })

  it('accept_invitation sends the exact payload and returns tickets + revoke token', async () => {
    const { services, calls } = fakeSupabase({
      rpc: {
        accept_invitation: ok({
          member_id: 'm1',
          face_ticket: 'F'.repeat(43),
          voice_ticket: 'V'.repeat(43),
          revoke_token: 'R'.repeat(43),
        }),
      },
    })
    const result = await services.invitations.acceptInvitation({
      token: 'tok',
      displayName: '  Sami ',
      relationship: 'family',
      consentVersion: CONSENT_VERSION,
      photos: [],
      allowVoice: true,
    })
    expect(calls[0]?.params).toEqual({
      token: 'tok',
      display_name: 'Sami',
      relationship: 'family',
      consent_version: '2026-12-12.v1',
      allow_face: true,
      allow_voice: true,
    })
    expect(result).toEqual({
      memberId: 'm1',
      revokeCode: 'R'.repeat(43),
      faceTicket: 'F'.repeat(43),
      voiceTicket: 'V'.repeat(43),
    })
  })

  it('the join flow sends the consent version the backend supports', () => {
    expect(CONSENT_VERSION).toBe(SUPPORTED_CONSENT_VERSION)
  })

  it('revoke_member, revoke_consent, delete_my_account (+ local sign-out)', async () => {
    const { services, calls, auth } = fakeSupabase()
    await services.circle.revokeMember('m1')
    await services.invitations.revokeConsent('R'.repeat(43))
    await services.account.deleteMyAccount()
    const rpcs = calls.filter((c) => c.kind === 'rpc')
    expect(rpcs.map((c) => [c.name, c.params])).toEqual([
      ['revoke_member', { member_id: 'm1' }],
      ['revoke_consent', { revoke_token: 'R'.repeat(43) }],
      ['delete_my_account', undefined],
    ])
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
})

describe('Supabase adapter: errors', () => {
  it('maps backend codes to ServiceError codes, never raw messages', async () => {
    const cases: [Result, string][] = [
      [fail({ code: 'P0001', message: 'invalid_or_expired_invitation' }), 'invitation_expired'],
      [fail({ code: 'P0001', message: 'invalid_input' }), 'validation'],
      [fail({ code: 'P0001', message: 'invalid_token' }), 'not_found'],
      [fail({ code: '23503', message: 'insert violates foreign key' }), 'unauthenticated'],
      [fail({ code: '42501', message: 'permission denied' }), 'unauthenticated'],
      [fail({ code: 'XX000', message: 'something internal' }), 'unknown'],
    ]
    for (const [result, code] of cases) {
      const { services } = fakeSupabase({ rpc: { accept_invitation: result } })
      const error = await services.invitations
        .acceptInvitation({
          token: 't',
          displayName: 'Sami',
          relationship: 'family',
          consentVersion: CONSENT_VERSION,
          photos: [],
        })
        .catch((e: unknown) => e)
      expect(error).toBeInstanceOf(ServiceError)
      expect(error).toMatchObject({ code })
    }
  })

  it('sign-in errors and sign-up without session (email confirmation on)', async () => {
    const bad = fakeSupabase({
      auth: {
        signInWithPassword: () =>
          Promise.resolve({ data: { user: null }, error: { code: 'invalid_credentials' } }),
      },
    })
    await expect(bad.services.auth.signIn({ email: 'a@b.c', password: 'x' })).rejects.toMatchObject(
      { code: 'invalid_credentials' },
    )

    const signUp = vi.fn((_input: unknown) =>
      Promise.resolve({ data: { user: USER, session: null }, error: null }),
    )
    const pending = fakeSupabase({ auth: { signUp } })
    await expect(
      pending.services.auth.signUp({ email: 'N@x.io ', password: 'secret123', displayName: 'N' }),
    ).rejects.toMatchObject({ code: 'email_not_confirmed' })
    expect(signUp.mock.calls[0]?.[0]).toMatchObject({
      email: 'n@x.io',
      options: { data: { display_name: 'N' } },
    })
  })
})

describe('Supabase adapter: tables', () => {
  it('lists non-revoked members: person_id = circle_members.id, derived colour, photo count', async () => {
    const { services, calls } = fakeSupabase({
      tables: {
        circle_members: [
          ok([
            {
              id: 'm2',
              display_name: 'Lina',
              relationship: 'friend',
              status: 'active',
              created_at: '2026-12-10T00:00:00Z',
            },
            {
              id: 'm1',
              display_name: 'Karim',
              relationship: 'cousin',
              status: 'pending',
              created_at: '2026-12-11T00:00:00Z',
            },
          ]),
        ],
        biometric_templates: [
          ok([
            {
              member_id: 'm2',
              modality: 'face',
              quality: { accepted: 4 },
              created_at: '2026-12-12T00:00:00Z',
            },
          ]),
        ],
        profiles: [
          ok({ settings: { audioEnabled: true, memberNotes: { m2: ['Amie du lycée'] } } }),
        ],
      },
    })
    const members = await services.circle.listMembers()
    expect(members.map((m) => m.displayName)).toEqual(['Karim', 'Lina'])
    expect(members[1]).toEqual({
      id: 'm2',
      displayName: 'Lina',
      relationship: 'friend',
      enrolledAt: '2026-12-12T00:00:00Z',
      photoCount: 4,
      voiceEnrolled: false,
      notes: ['Amie du lycée'],
      color: defaultSignatureColor('m2'),
    })
    expect(members[0]?.notes).toEqual([])
    expect(members[0]?.relationship).toBe('other') // free text from the backend
    expect(calls[0]?.ops).toContainEqual(['neq', ['status', 'revoked']])
    // never select the ciphertext
    expect(JSON.stringify(calls[1]?.ops)).not.toContain('embedding_enc')
  })

  it('stores memo notes in profiles.settings.memberNotes, keeping the other settings', async () => {
    const member = {
      id: 'm2',
      display_name: 'Lina',
      relationship: 'friend',
      status: 'active',
      created_at: '2026-12-10T00:00:00Z',
    }
    const settings = { audioEnabled: false, memberNotes: { m9: ['autre'] } }
    const { services, calls } = fakeSupabase({
      tables: {
        circle_members: [ok([member]), ok([member])],
        profiles: [ok({ settings }), ok({ settings }), ok(null), ok({ settings })],
      },
    })
    await services.circle.updateMember('m2', { notes: ['  Sa fille : Inès ', ''] })
    const update = calls.find((c) => c.name === 'profiles' && c.ops.some(([op]) => op === 'update'))
    expect(update?.ops[0]).toEqual([
      'update',
      [
        {
          settings: {
            audioEnabled: false,
            memberNotes: { m9: ['autre'], m2: ['Sa fille : Inès'] },
          },
        },
      ],
    ])
    // circle_members is not written for a notes-only change
    expect(
      calls.some((c) => c.name === 'circle_members' && c.ops.some(([op]) => op === 'update')),
    ).toBe(false)
    await expect(
      services.circle.updateMember('m2', { notes: ['a', 'b', 'c', 'd'] }),
    ).rejects.toEqual(new ServiceError('validation'))
  })

  it('getSession fills an empty profile name from sign-up metadata', async () => {
    const { services, calls } = fakeSupabase({
      tables: { profiles: [ok({ display_name: '' }), ok(null)] },
    })
    const session = await services.auth.getSession()
    expect(session?.user).toMatchObject({
      id: 'u1',
      displayName: 'Nadia',
      email: 'nadia@example.com',
    })
    expect(calls[1]?.ops[0]).toEqual(['update', [{ display_name: 'Nadia' }]])
  })

  it('settings live in profiles.settings (defaults merged, unknown keys kept)', async () => {
    const { services, calls } = fakeSupabase({
      tables: {
        profiles: [ok({ settings: { cooldownSeconds: 30, future: 1 } }), ok(null)],
      },
    })
    const next = await services.settings.updateSettings({ audioEnabled: false })
    expect(next).toEqual({
      audioEnabled: false,
      sensitivity: 'medium',
      cooldownSeconds: 30,
      announceProfile: 'normal',
      textSize: 'normal',
    })
    expect(calls[1]?.ops[0]).toEqual([
      'update',
      [{ settings: { cooldownSeconds: 30, future: 1, audioEnabled: false } }],
    ])
  })

  it('wearer voice state = a wearer template exists (owner-only read)', async () => {
    const { services, calls } = fakeSupabase({
      tables: { biometric_templates: [ok([{ id: 't1' }]), ok([])] },
    })
    await expect(services.account.hasWearerVoice()).resolves.toBe(true)
    expect(calls[0]?.ops).toContainEqual(['eq', ['is_wearer', true]])
    await expect(services.account.hasWearerVoice()).resolves.toBe(false)
  })

  it('protected calls without a session fail with unauthenticated', async () => {
    const { services } = fakeSupabase({ session: false })
    await expect(services.settings.getSettings()).rejects.toMatchObject({ code: 'unauthenticated' })
    await expect(services.auth.getSession()).resolves.toBeNull()
  })
})
