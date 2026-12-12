import type { AiEvent, AiMessage, AiTrack, AiTracksMessage } from '../types'

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Validates one untrusted event object. Returns null if malformed. */
export function parseAiEvent(value: unknown): AiEvent | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if (v.type !== 'face' && v.type !== 'voice') return null
  if (typeof v.person_id !== 'string' || v.person_id === '' || v.person_id.length > 128) return null
  if (!isFiniteNumber(v.confidence) || v.confidence < 0 || v.confidence > 1) return null
  if (!isFiniteNumber(v.time)) return null

  const event: AiEvent = {
    type: v.type,
    person_id: v.person_id,
    confidence: v.confidence,
    time: v.time,
  }
  if (Array.isArray(v.bbox) && v.bbox.length === 4 && v.bbox.every(isFiniteNumber)) {
    event.bbox = v.bbox as [number, number, number, number]
  }
  return event
}

const isBBox = (v: unknown): v is AiTrack['bbox'] =>
  Array.isArray(v) && v.length === 4 && v.every((n) => isFiniteNumber(n) && n >= 0 && n <= 1)

const MAX_TRACKS = 32

function parseAiTrack(value: unknown): AiTrack | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if (!isFiniteNumber(v.track_id)) return null
  if (v.status !== 'pending' && v.status !== 'known' && v.status !== 'unknown') return null
  if (!isBBox(v.bbox)) return null
  const personId =
    typeof v.person_id === 'string' && v.person_id !== '' && v.person_id.length <= 128
      ? v.person_id
      : null
  // "known" without a person_id is meaningless: show it as unknown, never guess a name.
  const status = v.status === 'known' && personId === null ? 'unknown' : v.status
  return {
    track_id: v.track_id,
    status,
    person_id: status === 'known' ? personId : null,
    bbox: v.bbox,
  }
}

/** Validates a "tracks" message (all faces in view). Returns null if malformed. */
export function parseAiTracks(value: unknown): AiTracksMessage | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if (v.type !== 'tracks' || !isFiniteNumber(v.time) || !Array.isArray(v.tracks)) return null
  const tracks = v.tracks
    .slice(0, MAX_TRACKS)
    .map(parseAiTrack)
    .filter((t): t is AiTrack => t !== null)
  return { type: 'tracks', time: v.time, tracks }
}

/**
 * Parses a WebSocket text frame: one message or an array (face/voice events, tracks).
 * Invalid items are dropped.
 */
export function parseAiMessage(data: unknown): AiMessage[] {
  if (typeof data !== 'string') return []
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    return []
  }
  const items: unknown[] = Array.isArray(json) ? json : [json]
  return items
    .map((item): AiMessage | null =>
      (item as { type?: unknown } | null)?.type === 'tracks'
        ? parseAiTracks(item)
        : parseAiEvent(item),
    )
    .filter((m): m is AiMessage => m !== null)
}
