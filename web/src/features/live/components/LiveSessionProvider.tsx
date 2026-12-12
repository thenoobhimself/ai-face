import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCircleMembers } from '@/features/circle/api/circle'
import { useSettings, useUpdateSettings } from '@/features/settings/api/settings'
import { env } from '@/shared/config/env'
import { useWakeLock } from '@/shared/hooks/useWakeLock'
import { randomId } from '@/shared/lib/id'
import { createAnnouncer, getSpeech } from '@/shared/speech'
import { useAiEvents } from '../hooks/useAiEvents'
import { useWhepPlayer } from '../hooks/useWhepPlayer'
import { resolveEvent, type Recognition } from '../lib/recognition'
import type { AiEvent } from '../types'
import { LiveSessionContext, type LiveSession } from './liveSessionContext'

const BANNER_MS = 8000
const RECENT_MAX = 5

/**
 * One live session for the whole authenticated app: the video connection and the
 * announcements keep running while the user switches tabs (circle, settings...).
 */
export function LiveSessionProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false)
  const [current, setCurrent] = useState<Recognition | null>(null)
  const [recent, setRecent] = useState<Recognition[]>([])
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [announcer] = useState(() => createAnnouncer(getSpeech()))

  const { data: members = [] } = useCircleMembers()
  const { settings } = useSettings()
  const updateSettings = useUpdateSettings()

  const player = useWhepPlayer(active, { url: env.whepUrl })
  useWakeLock(active)

  const onEvent = (event: AiEvent) => {
    const member = resolveEvent(event, members, settings.sensitivity)
    if (!member) return
    const recognition: Recognition = {
      id: randomId(),
      member,
      source: event.type,
      confidence: event.confidence,
      at: Date.now(),
    }
    setCurrent(recognition)
    setRecent((list) =>
      [recognition, ...list.filter((r) => r.member.id !== member.id)].slice(0, RECENT_MAX),
    )
    if (bannerTimer.current) clearTimeout(bannerTimer.current)
    bannerTimer.current = setTimeout(() => setCurrent(null), BANNER_MS)

    if (settings.audioEnabled) {
      announcer.announce(member.id, member.displayName, settings.cooldownSeconds * 1000)
    }
  }

  const personIds = useMemo(() => members.map((m) => m.id), [members])
  const { status: aiStatus } = useAiEvents({ enabled: active, onEvent, personIds })

  useEffect(
    () => () => {
      if (bannerTimer.current) clearTimeout(bannerTimer.current)
    },
    [],
  )

  const start = useCallback(() => {
    getSpeech().unlock()
    setActive(true)
  }, [])

  const stop = useCallback(() => {
    setActive(false)
    setCurrent(null)
    getSpeech().cancel()
    announcer.reset()
  }, [announcer])

  const setAudioEnabled = useCallback(
    (enabled: boolean) => {
      if (enabled) getSpeech().unlock()
      else getSpeech().cancel()
      updateSettings.mutate({ audioEnabled: enabled })
    },
    [updateSettings],
  )

  const value: LiveSession = {
    active,
    start,
    stop,
    player,
    aiStatus,
    current,
    recent,
    audioEnabled: settings.audioEnabled,
    setAudioEnabled,
  }

  return <LiveSessionContext value={value}>{children}</LiveSessionContext>
}
