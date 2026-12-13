/**
 * Domain models shared by every adapter (mock today, Supabase later).
 * Dates are ISO-8601 strings so they serialize identically everywhere.
 */

export interface User {
  id: string
  email: string
  displayName: string
  createdAt: string
}

export interface Session {
  user: User
}

export const RELATIONSHIPS = [
  'family',
  'partner',
  'friend',
  'colleague',
  'caregiver',
  'other',
] as const
export type Relationship = (typeof RELATIONSHIPS)[number]

/**
 * A consented person in the user's private circle.
 * `id` is the opaque person_id the AI service sends in recognition events.
 */
export interface CircleMember {
  id: string
  displayName: string
  relationship: Relationship
  enrolledAt: string
  photoCount: number
  /** A voice template exists (voice recognition enrolled). */
  voiceEnrolled?: boolean
  /** Owner's private memo ("fiche mémo"): up to MAX_NOTES short lines. */
  notes?: string[]
  /** Signature colour key: the same colour everywhere this person appears. */
  color: SignatureColor
}

/** Owner-side edits of a member (name, relationship, memo notes). */
export interface MemberUpdate {
  displayName?: string
  relationship?: Relationship
  notes?: string[]
}

export const MAX_NOTES = 3
export const MAX_NOTE_LENGTH = 80

/** Trimmed, non-empty notes; null if there are too many or one is too long. */
export function normalizeNotes(notes: readonly string[]): string[] | null {
  const clean = notes.map((n) => n.trim()).filter((n) => n !== '')
  if (clean.length > MAX_NOTES || clean.some((n) => n.length > MAX_NOTE_LENGTH)) return null
  return clean
}

/** Per-person signature colours (keys only: the UI owns the actual palette). */
export const SIGNATURE_COLORS = ['amber', 'purple', 'coral', 'teal', 'blue', 'rose'] as const
export type SignatureColor = (typeof SIGNATURE_COLORS)[number]

export function isSignatureColor(value: unknown): value is SignatureColor {
  return typeof value === 'string' && (SIGNATURE_COLORS as readonly string[]).includes(value)
}

/** Stable default colour for a person without one (same id = same colour). */
export function defaultSignatureColor(id: string): SignatureColor {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return SIGNATURE_COLORS[hash % SIGNATURE_COLORS.length] ?? 'amber'
}

/** Stored status. "expired" is derived from expiresAt, never stored. */
export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked'

/** Owner-side view, returned by create_invitation. */
export interface Invitation {
  id: string
  token: string
  createdAt: string
  expiresAt: string
  status: InvitationStatus
}

/** Public guest-side view, returned by get_invitation (no private data). */
export interface InvitationSummary {
  inviterName: string
  expiresAt: string
  status: InvitationStatus
}

export interface AcceptInvitationInput {
  token: string
  displayName: string
  relationship: Relationship
  /** Version of the consent text the guest accepted (kept in the consent record). */
  consentVersion: string
  /**
   * 3-5 face photos, used ONLY to compute embeddings, then discarded.
   * Never persisted client-side, never stored raw server-side.
   */
  photos: Blob[]
  /** Guest also agreed to voice recognition (separate, explicit box). Default false. */
  allowVoice?: boolean
}

export interface AcceptInvitationResult {
  memberId: string
  /** Lets the guest withdraw consent later (revoke_consent) without an account. */
  revokeCode: string
  /**
   * Supabase only: single-use, 30-min tickets for POST /ai/enroll/face|voice.
   * Kept in memory, never logged or stored.
   */
  faceTicket?: string
  voiceTicket?: string
}

export type Sensitivity = 'low' | 'medium' | 'high'

export const TEXT_SIZES = ['normal', 'large', 'xlarge'] as const
/** App-wide text size (root font-size scale). */
export type TextSize = (typeof TEXT_SIZES)[number]

export const ANNOUNCE_PROFILES = ['discreet', 'normal', 'assisted'] as const
/** What is spoken: first name / + relationship / + first memo note. */
export type AnnounceProfile = (typeof ANNOUNCE_PROFILES)[number]

export interface UserSettings {
  /** Voice announcements on/off */
  audioEnabled: boolean
  /** Recognition strictness (maps to an AI threshold server-side) */
  sensitivity: Sensitivity
  /** Do not re-announce the same person within this many seconds */
  cooldownSeconds: number
  /** Spoken content of an announcement */
  announceProfile: AnnounceProfile
  /** App-wide text size */
  textSize: TextSize
}

export const DEFAULT_SETTINGS: UserSettings = {
  audioEnabled: true,
  sensitivity: 'medium',
  cooldownSeconds: 60,
  announceProfile: 'normal',
  textSize: 'normal',
}

/** Shared by every adapter: throws nothing, returns false if a value is out of range. */
export function isValidSettings(s: UserSettings): boolean {
  return (
    Number.isInteger(s.cooldownSeconds) &&
    s.cooldownSeconds >= 5 &&
    s.cooldownSeconds <= 600 &&
    ['low', 'medium', 'high'].includes(s.sensitivity) &&
    (ANNOUNCE_PROFILES as readonly string[]).includes(s.announceProfile) &&
    (TEXT_SIZES as readonly string[]).includes(s.textSize)
  )
}

/** Business rules shared with the backend (DATABASE_TEAM_BRIEF). */
export const INVITATION_TTL_MS = 48 * 60 * 60 * 1000
export const MIN_ENROLL_PHOTOS = 3
export const MAX_ENROLL_PHOTOS = 5
export const MAX_NAME_LENGTH = 50
