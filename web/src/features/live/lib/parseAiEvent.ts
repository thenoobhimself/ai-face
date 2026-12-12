import type { AiEvent } from '../types'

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

/** Parses a WebSocket text frame: one event or an array of events. Invalid items are dropped. */
export function parseAiMessage(data: unknown): AiEvent[] {
  if (typeof data !== 'string') return []
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    return []
  }
  const items: unknown[] = Array.isArray(json) ? json : [json]
  return items.map(parseAiEvent).filter((e): e is AiEvent => e !== null)
}
