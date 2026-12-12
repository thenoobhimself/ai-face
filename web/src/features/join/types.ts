export type { AcceptInvitationInput, InvitationSummary, Relationship } from '@/services'

/** Guest flow steps. */
export type JoinStep = 'summary' | 'consent' | 'identity' | 'photos' | 'voice' | 'done' | 'declined'

/** A captured photo: kept in memory only, until upload. */
export interface CapturedPhoto {
  id: string
  blob: Blob
  /** object URL for the thumbnail; must be revoked when the photo is dropped */
  url: string
}
