import { useEffect, useEffectEvent, useState } from 'react'
import { env } from '@/shared/config/env'
import { toWebSocketUrl } from '@/shared/lib/url'
import { AiEventsClient, type AiConnectionStatus } from '../lib/aiEventsClient'
import type { AiEvent, AiTracksMessage } from '../types'

interface UseAiEventsOptions {
  enabled: boolean
  onEvent: (event: AiEvent) => void
  /** Faces in view (boxes). Not emitted by the dev mock (use ?mock=1 for fake boxes). */
  onTracks?: (message: AiTracksMessage) => void
  /** Used by the dev mock emitter only. */
  personIds: readonly string[]
}

/**
 * Recognition events from the AI service (WebSocket, auto-reconnect).
 * In dev with VITE_MOCK_AI_EVENTS=true, a fake emitter replaces the socket.
 */
export function useAiEvents({ enabled, onEvent, onTracks, personIds }: UseAiEventsOptions) {
  const [socketStatus, setSocketStatus] = useState<AiConnectionStatus>('idle')
  const emit = useEffectEvent((event: AiEvent) => onEvent(event))
  const emitTracks = useEffectEvent((message: AiTracksMessage) => onTracks?.(message))
  const getPersonIds = useEffectEvent(() => personIds)
  // import.meta.env.DEV must appear literally so the mock is dropped from prod builds.
  const useMock = import.meta.env.DEV && env.mockAiEvents

  useEffect(() => {
    if (!enabled) return

    if (import.meta.env.DEV && useMock) {
      let stop: (() => void) | null = null
      let cancelled = false
      void import('../dev/mockAiEvents').then(({ startMockAiEvents }) => {
        if (cancelled) return
        stop = startMockAiEvents({ getPersonIds: () => getPersonIds(), onEvent: (e) => emit(e) })
      })
      return () => {
        cancelled = true
        stop?.()
      }
    }

    const client = new AiEventsClient({
      url: toWebSocketUrl(env.aiWsUrl),
      onEvent: (e) => emit(e),
      onTracks: (m) => emitTracks(m),
    })
    const unsubscribe = client.subscribe(setSocketStatus)
    client.start()

    const reconnect = () => client.reconnectNow()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') reconnect()
    }
    window.addEventListener('online', reconnect)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('online', reconnect)
      document.removeEventListener('visibilitychange', onVisibility)
      unsubscribe()
      client.stop()
    }
  }, [enabled, useMock])

  const status: AiConnectionStatus = !enabled ? 'idle' : useMock ? 'mock' : socketStatus
  return { status }
}
