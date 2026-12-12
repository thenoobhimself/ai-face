import type { CircleMember, Sensitivity } from '@/services'
import type { AiEvent } from '../types'

/**
 * Client-side minimum confidence per sensitivity setting. The AI service applies its
 * own calibrated thresholds; this is a second, user-controlled filter.
 * "high" sensitivity = recognizes more readily.
 * Scale (voice module, same mapping for faces in the AI service): 0.5 = similarity exactly
 * at the server threshold, 1.0 = similarity >= 0.75. PROVISIONAL until calibration.
 */
export const MIN_CONFIDENCE: Record<Sensitivity, number> = {
  low: 0.7,
  medium: 0.6,
  high: 0.5,
}

export interface Recognition {
  /** unique per occurrence (React key) */
  id: string
  member: CircleMember
  source: AiEvent['type']
  confidence: number
  /** ms epoch, client clock */
  at: number
}

/**
 * Maps an AI event to a circle member, or null if it must be ignored:
 * unknown person_id (revoked member, stale server cache) or confidence too low.
 * A wrong name is worse than no name: when in doubt, say nothing.
 */
export function resolveEvent(
  event: AiEvent,
  members: readonly CircleMember[],
  sensitivity: Sensitivity,
): CircleMember | null {
  if (event.confidence < MIN_CONFIDENCE[sensitivity]) return null
  return members.find((m) => m.id === event.person_id) ?? null
}
