/**
 * DEV ONLY. Fake AI recognition events, until the AI service exists.
 * Loaded through a dynamic import guarded by import.meta.env.DEV, so it is not in
 * production bundles.
 */
import type { AiEvent } from '../types'

const MANUAL_EVENT = 'faceconnect:mock-ai'

interface MockOptions {
  /** Current circle person_ids (read at each tick). */
  getPersonIds: () => readonly string[]
  onEvent: (event: AiEvent) => void
  /** Random delay between automatic events. 0 = manual only. */
  minIntervalMs?: number
  maxIntervalMs?: number
}

function makeEvent(personId: string, type: AiEvent['type']): AiEvent {
  const event: AiEvent = {
    type,
    person_id: personId,
    confidence: Math.round((0.8 + Math.random() * 0.18) * 100) / 100,
    time: Date.now() / 1000,
  }
  if (type === 'face') event.bbox = [0.33, 0.22, 0.48, 0.56]
  return event
}

/** Starts the emitter. Returns a stop function. */
export function startMockAiEvents({
  getPersonIds,
  onEvent,
  minIntervalMs = 10_000,
  maxIntervalMs = 20_000,
}: MockOptions): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null

  const scheduleNext = () => {
    if (minIntervalMs <= 0) return
    const delay = minIntervalMs + Math.random() * (maxIntervalMs - minIntervalMs)
    timer = setTimeout(() => {
      const ids = getPersonIds()
      const id = ids[Math.floor(Math.random() * ids.length)]
      if (id) onEvent(makeEvent(id, Math.random() < 0.7 ? 'face' : 'voice'))
      scheduleNext()
    }, delay)
  }

  const onManual = (e: Event) => {
    const { personId, type } = (e as CustomEvent<{ personId: string; type: AiEvent['type'] }>)
      .detail
    onEvent(makeEvent(personId, type))
  }

  window.addEventListener(MANUAL_EVENT, onManual)
  scheduleNext()
  return () => {
    window.removeEventListener(MANUAL_EVENT, onManual)
    if (timer) clearTimeout(timer)
  }
}

/** Trigger one event by hand (DevAiPanel). */
export function emitMockAiEvent(personId: string, type: AiEvent['type']): void {
  window.dispatchEvent(new CustomEvent(MANUAL_EVENT, { detail: { personId, type } }))
}
