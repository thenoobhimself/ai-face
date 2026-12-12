import { createContext, use } from 'react'
import type { AiConnectionStatus } from '../lib/aiEventsClient'
import type { Recognition } from '../lib/recognition'
import type { WhepState } from '../lib/whepClient'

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
  audioEnabled: boolean
  setAudioEnabled: (enabled: boolean) => void
}

export const LiveSessionContext = createContext<LiveSession | null>(null)

export function useLiveSession(): LiveSession {
  const ctx = use(LiveSessionContext)
  if (!ctx) throw new Error('useLiveSession() doit être utilisé dans <LiveSessionProvider>.')
  return ctx
}
