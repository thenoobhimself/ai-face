/**
 * Supabase adapter (VITE_DATA_ADAPTER=supabase). Same `Services` contract as the mock.
 * RPC names and payloads: supabase/API.md (backend team = source of truth).
 *
 * - Only the public anon key is used here; RLS + RPC grants protect the data.
 * - CircleMember.id = circle_members.id = the opaque person_id the AI service sends.
 * - Signature colour: derived from the member id (deterministic, no schema change).
 * - Tokens (invitation, revoke, tickets) are never logged or cached.
 */
import { createClient, type SupabaseClient, type User as AuthUser } from '@supabase/supabase-js'
import { randomId } from '@/shared/lib/id'
import { ServiceError } from '../errors'
import type {
  AccountService,
  AuthService,
  CircleService,
  InvitationService,
  Services,
  SettingsService,
} from '../interfaces'
import {
  DEFAULT_SETTINGS,
  isValidSettings,
  defaultSignatureColor,
  MAX_NAME_LENGTH,
  normalizeNotes,
  RELATIONSHIPS,
  type CircleMember,
  type Relationship,
  type Session,
  type UserSettings,
} from '../types'
import { toServiceError, unwrap } from './errors'

/** The only consent text version the backend accepts today (API.md). */
export const SUPPORTED_CONSENT_VERSION = '2026-12-12.v1'

const MEMBER_COLUMNS = 'id,display_name,relationship,status,created_at'

interface MemberRow {
  id: string
  display_name: string
  relationship: string
  status: 'pending' | 'active' | 'revoked'
  created_at: string
}

interface TemplateRow {
  member_id: string | null
  modality: 'face' | 'voice'
  quality: Record<string, unknown> | null
  created_at: string
}

const toRelationship = (value: string): Relationship =>
  (RELATIONSHIPS as readonly string[]).includes(value) ? (value as Relationship) : 'other'

/** Photo count stored by the AI service in the face template quality (enrollment metrics). */
function photoCount(t: TemplateRow | undefined): number {
  const n = t?.quality?.['accepted']
  return typeof n === 'number' ? n : 0
}

/**
 * Memo notes live in the owner's `profiles.settings` jsonb (owner-only by RLS), keyed by
 * member id: `{ memberNotes: { "<member uuid>": ["...", "..."] } }`. No schema change.
 */
const NOTES_KEY = 'memberNotes'
type NotesById = Record<string, string[]>

function readNotes(settings: Record<string, unknown> | null | undefined): NotesById {
  const raw = settings?.[NOTES_KEY]
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: NotesById = {}
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(value)) out[id] = value.filter((n): n is string => typeof n === 'string')
  }
  return out
}

export function toMember(
  row: MemberRow,
  templates: readonly TemplateRow[],
  notes: NotesById = {},
): CircleMember {
  const face = templates.find((t) => t.member_id === row.id && t.modality === 'face')
  const voice = templates.some((t) => t.member_id === row.id && t.modality === 'voice')
  return {
    id: row.id,
    displayName: row.display_name,
    relationship: toRelationship(row.relationship),
    enrolledAt: face?.created_at ?? row.created_at,
    photoCount: photoCount(face),
    voiceEnrolled: voice,
    notes: notes[row.id] ?? [],
    color: defaultSignatureColor(row.id),
  }
}

/** Known settings keys only (the jsonb may hold others: kept untouched in the row). */
function toSettings(raw: Record<string, unknown>): UserSettings {
  const s = { ...DEFAULT_SETTINGS, ...(raw as Partial<UserSettings>) }
  return {
    audioEnabled: s.audioEnabled,
    sensitivity: s.sensitivity,
    cooldownSeconds: s.cooldownSeconds,
    announceProfile: s.announceProfile,
    textSize: s.textSize,
  }
}

function validateSettings(s: UserSettings): void {
  if (!isValidSettings(s)) throw new ServiceError('validation')
}

export function createSupabaseServices(db: SupabaseClient): Services {
  const rpc = <T = null>(name: string, params?: Record<string, unknown>) =>
    unwrap<T>(db.rpc(name, params))

  const requireUser = async (): Promise<AuthUser> => {
    const { data } = await db.auth.getSession()
    if (!data.session) throw new ServiceError('unauthenticated')
    return data.session.user
  }

  /** Auth user + profile -> app Session. Fills an empty profile name from sign-up metadata. */
  const toSession = async (user: AuthUser): Promise<Session> => {
    const { data: profile } = await db
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle<{ display_name: string }>()
    const metaName =
      typeof user.user_metadata['display_name'] === 'string'
        ? user.user_metadata['display_name'].trim()
        : ''
    let displayName = profile?.display_name ?? ''
    if (displayName === '' && metaName !== '') {
      displayName = metaName
      await db.from('profiles').update({ display_name: metaName }).eq('id', user.id)
    }
    return {
      user: {
        id: user.id,
        email: user.email ?? '',
        displayName: displayName || (user.email ?? '').split('@')[0] || '',
        createdAt: user.created_at,
      },
    }
  }

  const readSettingsRow = async (userId: string) =>
    unwrap<{ settings: Record<string, unknown> }>(
      db.from('profiles').select('settings').eq('id', userId).single(),
    )

  const loadMembers = async (onlyId?: string): Promise<CircleMember[]> => {
    const user = await requireUser()
    let members = db.from('circle_members').select(MEMBER_COLUMNS).neq('status', 'revoked')
    if (onlyId) members = members.eq('id', onlyId)
    const [rows, templates, profile] = await Promise.all([
      unwrap<MemberRow[]>(members),
      // Metadata only: embedding_enc is not readable by the owner (and never needed here).
      unwrap<TemplateRow[]>(
        db.from('biometric_templates').select('member_id,modality,quality,created_at'),
      ),
      readSettingsRow(user.id),
    ])
    const notes = readNotes(profile.settings)
    return rows
      .map((row) => toMember(row, templates, notes))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'))
  }

  const auth: AuthService = {
    async getSession() {
      const { data } = await db.auth.getSession()
      return data.session ? toSession(data.session.user) : null
    },

    async signIn({ email, password }) {
      const { data, error } = await db.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      })
      if (error) throw toServiceError(error)
      return toSession(data.user)
    },

    async signUp({ email, password, displayName }) {
      const name = displayName.trim()
      if (name === '' || name.length > MAX_NAME_LENGTH) throw new ServiceError('validation')
      const { data, error } = await db.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { data: { display_name: name }, emailRedirectTo: window.location.origin },
      })
      if (error) throw toServiceError(error)
      // Email confirmation enabled on the project: account created, no session yet.
      if (!data.session || !data.user) throw new ServiceError('email_not_confirmed')
      return toSession(data.user)
    },

    async signOut() {
      const { error } = await db.auth.signOut()
      if (error) throw toServiceError(error)
    },

    onAuthStateChange(listener) {
      const { data } = db.auth.onAuthStateChange((event, session) => {
        if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT' && event !== 'USER_UPDATED') return
        // supabase-js: never await other client calls inside this callback (deadlock).
        setTimeout(() => {
          if (!session) return listener(null)
          void toSession(session.user).then(listener, () => listener(null))
        }, 0)
      })
      return () => data.subscription.unsubscribe()
    },
  }

  /** Read-modify-write of settings.memberNotes; other settings keys are kept untouched. */
  const writeNotes = async (userId: string, memberId: string, notes: string[]) => {
    const row = await readSettingsRow(userId)
    const all = readNotes(row.settings)
    if (notes.length === 0 && !(memberId in all)) return
    if (notes.length > 0) all[memberId] = notes
    else delete all[memberId]
    await unwrap(
      db
        .from('profiles')
        .update({ settings: { ...(row.settings ?? {}), [NOTES_KEY]: all } })
        .eq('id', userId),
    )
  }

  const circle: CircleService = {
    listMembers: () => loadMembers(),

    async renameMember(memberId, displayName) {
      const name = displayName.trim()
      if (name === '' || name.length > MAX_NAME_LENGTH) throw new ServiceError('validation')
      await requireUser()
      const updated = await unwrap<{ id: string }[]>(
        db.from('circle_members').update({ display_name: name }).eq('id', memberId).select('id'),
      )
      if (updated.length === 0) throw new ServiceError('not_found')
      const [member] = await loadMembers(memberId)
      if (!member) throw new ServiceError('not_found')
      return member
    },

    async updateMember(memberId, patch) {
      const user = await requireUser()
      const columns: Record<string, string> = {}
      if (patch.displayName !== undefined) {
        const name = patch.displayName.trim()
        if (name === '' || name.length > MAX_NAME_LENGTH) throw new ServiceError('validation')
        columns['display_name'] = name
      }
      if (patch.relationship !== undefined) {
        if (!RELATIONSHIPS.includes(patch.relationship)) throw new ServiceError('validation')
        columns['relationship'] = patch.relationship
      }
      let notes: string[] | null = null
      if (patch.notes !== undefined) {
        notes = normalizeNotes(patch.notes)
        if (!notes) throw new ServiceError('validation')
      }
      // The member must exist and belong to the owner (RLS) before notes are written.
      const [current] = await loadMembers(memberId)
      if (!current) throw new ServiceError('not_found')
      if (Object.keys(columns).length > 0) {
        const updated = await unwrap<{ id: string }[]>(
          db.from('circle_members').update(columns).eq('id', memberId).select('id'),
        )
        if (updated.length === 0) throw new ServiceError('not_found')
      }
      if (notes) await writeNotes(user.id, memberId, notes)
      const [member] = await loadMembers(memberId)
      if (!member) throw new ServiceError('not_found')
      return member
    },

    async revokeMember(memberId) {
      await rpc('revoke_member', { member_id: memberId })
      // Drop the private memo too (best effort: the member is already revoked).
      const user = await requireUser()
      await writeNotes(user.id, memberId, []).catch(() => undefined)
    },
  }

  const invitations: InvitationService = {
    async createInvitation() {
      const data = await rpc<{ token: string; expires_at: string }>('create_invitation')
      return {
        id: randomId('inv_'), // the RPC returns no id (only a token hash is stored)
        token: data.token,
        createdAt: new Date().toISOString(),
        expiresAt: data.expires_at,
        status: 'pending',
      }
    },

    async getInvitation(token) {
      const data = await rpc<{ valid: boolean; owner_display_name?: string; expires_at?: string }>(
        'get_invitation',
        { token },
      )
      // invalid, used and expired all look the same (by design): ask for a new invitation
      if (!data.valid || !data.expires_at) throw new ServiceError('invitation_expired')
      const owner = data.owner_display_name ?? ''
      return {
        inviterName: owner.split(' ')[0] ?? owner,
        expiresAt: data.expires_at,
        status: 'pending',
      }
    },

    async acceptInvitation(input) {
      const data = await rpc<{
        member_id: string
        face_ticket?: string
        voice_ticket?: string
        revoke_token: string
      }>('accept_invitation', {
        token: input.token,
        display_name: input.displayName.trim(),
        relationship: input.relationship,
        consent_version: input.consentVersion,
        allow_face: true,
        allow_voice: input.allowVoice ?? false,
      })
      return {
        memberId: data.member_id,
        revokeCode: data.revoke_token,
        ...(data.face_ticket ? { faceTicket: data.face_ticket } : {}),
        ...(data.voice_ticket ? { voiceTicket: data.voice_ticket } : {}),
      }
    },

    async revokeConsent(revokeCode) {
      await rpc('revoke_consent', { revoke_token: revokeCode })
    },
  }

  const settings: SettingsService = {
    async getSettings() {
      const user = await requireUser()
      const row = await readSettingsRow(user.id)
      return toSettings(row.settings)
    },

    async updateSettings(patch) {
      const user = await requireUser()
      const row = await readSettingsRow(user.id)
      // keep unknown keys (other app versions) in the jsonb
      const raw = { ...row.settings, ...patch }
      const next = toSettings(raw)
      validateSettings(next)
      await unwrap(db.from('profiles').update({ settings: raw }).eq('id', user.id))
      return next
    },
  }

  const account: AccountService = {
    async deleteMyAccount() {
      await rpc('delete_my_account')
      // The user no longer exists server-side: drop the local session only (API.md).
      await db.auth.signOut({ scope: 'local' })
    },

    async createWearerTicket() {
      const data = await rpc<{ ticket: string }>('create_wearer_ticket')
      return data.ticket
    },

    async hasWearerVoice() {
      await requireUser()
      // Owner-only by RLS (template_read); metadata column only.
      const rows = await unwrap<{ id: string }[]>(
        db.from('biometric_templates').select('id').eq('is_wearer', true).limit(1),
      )
      return rows.length > 0
    },
  }

  return { auth, circle, invitations, settings, account }
}

export function createSupabaseClient(url: string, anonKey: string): SupabaseClient {
  if (!url || !anonKey) {
    throw new Error(
      'VITE_DATA_ADAPTER=supabase : VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY sont requis.',
    )
  }
  // supabase-js generics differ between createClient() and SupabaseClient (untyped schema)
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const client: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'faceconnect.auth' },
  })
  return client
}
