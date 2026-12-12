import { createContext, use } from 'react'
import type { AiConnectionStatus } from '../lib/aiEventsClient'
import type { Detection } from '../lib/faceDetections'
import type { Recognition } from '../lib/recognition'
import type { WhepState } from '../lib/whepClient'

/**
 * Live diagnostics for the dev debug panel. Mutated in place (no re-render per message):
 * the panel samples it on a timer.
 */
export interface LiveDebugStats {
  /** AI messages received since the session started (events + tracks). */
  messages: number
  lastMessageAt: number | null
  tracksCount: number
  /** Last face/voice event BEFORE the circle/sensitivity filter, and whether it passed. */
  lastEvent: {
    type: 'face' | 'voice'
    personId: string
    confidence: number
    accepted: boolean
  } | null
  /** Last voice event (before the filter), with its client receive time. */
  lastVoice: {
    personId: string
    confidence: number
    accepted: boolean
    at: number
  } | null
  voiceEvents: number
}

export interface LiveSession {
  active: boolean
  /** Call from a tap handler (unlocks speech on iOS). */
  start: () => void
  stop: () => void
  player: WhepState & { retry: () => void }
  aiStatus: AiConnectionStatus
  /** Last recognized person, cleared after a few seconds (banner). */
  current: Recognition | null
  /** Recent recognitions, newest first. In memory only, never persisted. */
  recent: Recognition[]
  /** Current "🎙 X parle" toasts, newest first (max 2, each removed after ~4.5 s). */
  voiceToasts: Recognition[]
  /** Faces in view from the AI service, resolved against the circle (overlay boxes). */
  faces: Detection[]
  audioEnabled: boolean
  /** Speech was unlocked by a tap in this page (browser autoplay policy). */
  audioUnlocked: boolean
  /** "Activer le son" tap: unlocks speech audibly, saves audioEnabled, starts the live. */
  enableSound: () => void
  /** Circle size known to the app (person_id -> name). */
  circleSize: number
  /** Current diagnostics (dev debug panel; read it from a timer, not during render). */
  getDebugStats: () => LiveDebugStats
}

export const LiveSessionContext = createContext<LiveSession | null>(null)

export function useLiveSession(): LiveSession {
  const ctx = use(LiveSessionContext)
  if (!ctx) throw new Error('useLiveSession() doit être utilisé dans <LiveSessionProvider>.')
  return ctx
}
