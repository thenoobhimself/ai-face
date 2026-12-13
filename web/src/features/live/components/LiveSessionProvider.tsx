import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useCircleMembers } from '@/features/circle/api/circle'
import { useSettings, useUpdateSettings } from '@/features/settings/api/settings'
import { env } from '@/shared/config/env'
import { useT } from '@/shared/i18n'
import { useWakeLock } from '@/shared/hooks/useWakeLock'
import { randomId } from '@/shared/lib/id'
import { createAnnouncer, getSpeech } from '@/shared/speech'
import { useAiEvents } from '../hooks/useAiEvents'
import { useWhepPlayer } from '../hooks/useWhepPlayer'
import { announcementText } from '../lib/announcement'
import { tracksToDetections } from '../lib/faceDetections'
import { resolveEvent, type Recognition } from '../lib/recognition'
import { createCorroborator } from '../lib/voiceMatch'
import type { AiEvent, AiTrack, AiTracksMessage } from '../types'
import { LiveSessionContext, type LiveDebugStats, type LiveSession } from './liveSessionContext'

const BANNER_MS = 8000
const RECENT_MAX = 5
/** Boxes disappear if the AI service stops sending tracks (camera or service down). */
const TRACKS_STALE_MS = 1500
/** How long the "visage + voix" badge stays on a face label after face and voice agreed. */
const VOICE_MATCH_BADGE_MS = 5000
/** Voice toasts: at most this many stacked, each one shown this long (matches the CSS animation). */
const VOICE_TOASTS_MAX = 2
const VOICE_TOAST_MS = 4500

/**
 * One live session for the whole authenticated app: the video connection and the
 * announcements keep running while the user switches tabs (circle, settings...).
 */
export function LiveSessionProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false)
  const [current, setCurrent] = useState<Recognition | null>(null)
  const [recent, setRecent] = useState<Recognition[]>([])
  const [tracks, setTracks] = useState<AiTrack[]>([])
  const [voiceToasts, setVoiceToasts] = useState<Recognition[]>([])
  const toastTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const [voiceMatched, setVoiceMatched] = useState<ReadonlySet<string>>(() => new Set())
  const [corroborator] = useState(() => createCorroborator())
  const matchTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tracksTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const t = useT()
  const [announcer] = useState(() => createAnnouncer(getSpeech()))
  const debug = useRef<LiveDebugStats>({
    messages: 0,
    lastMessageAt: null,
    tracksCount: 0,
    lastEvent: null,
    lastVoice: null,
    voiceEvents: 0,
  })

  const { data: members = [] } = useCircleMembers()
  const personIds = useMemo(() => members.map((m) => m.id), [members])
  const { settings } = useSettings()
  const updateSettings = useUpdateSettings()

  const player = useWhepPlayer(active, { url: env.whepUrl })
  const speech = getSpeech()
  const audioUnlocked = useSyncExternalStore(speech.subscribe, speech.isUnlocked)
  useWakeLock(active)

  /** Face and voice of `personId` agreed: show the badge on their label for a while. */
  const markVoiceMatch = (personId: string) => {
    setVoiceMatched((prev) => (prev.has(personId) ? prev : new Set(prev).add(personId)))
    const timers = matchTimers.current
    clearTimeout(timers.get(personId))
    timers.set(
      personId,
      setTimeout(() => {
        timers.delete(personId)
        setVoiceMatched((prev) => {
          const next = new Set(prev)
          next.delete(personId)
          return next
        })
      }, VOICE_MATCH_BADGE_MS),
    )
  }

  const onEvent = (event: AiEvent) => {
    const member = resolveEvent(event, members, settings.sensitivity)
    const now = Date.now()
    debug.current.messages++
    debug.current.lastMessageAt = now
    debug.current.lastEvent = {
      type: event.type,
      personId: event.person_id,
      confidence: event.confidence,
      accepted: member !== null,
    }
    if (event.type === 'voice') {
      debug.current.voiceEvents++
      debug.current.lastVoice = {
        personId: event.person_id,
        confidence: event.confidence,
        accepted: member !== null,
        at: now,
      }
    }
    if (!member) return
    const recognition: Recognition = {
      id: randomId(),
      member,
      source: event.type,
      confidence: event.confidence,
      at: now,
    }
    const agreed =
      event.type === 'voice'
        ? corroborator.heardVoice(member.id, now)
        : corroborator.seenFace(member.id, now)
    if (agreed) markVoiceMatch(member.id)
    if (event.type === 'voice') {
      // Same speaker again: replace their toast. Another speaker: stack (max 2).
      setVoiceToasts((list) =>
        [recognition, ...list.filter((r) => r.member.id !== member.id)].slice(0, VOICE_TOASTS_MAX),
      )
      toastTimers.current.set(
        recognition.id,
        setTimeout(() => {
          toastTimers.current.delete(recognition.id)
          setVoiceToasts((list) => list.filter((r) => r.id !== recognition.id))
        }, VOICE_TOAST_MS),
      )
    }
    setCurrent(recognition)
    setRecent((list) =>
      [recognition, ...list.filter((r) => r.member.id !== member.id)].slice(0, RECENT_MAX),
    )
    if (bannerTimer.current) clearTimeout(bannerTimer.current)
    bannerTimer.current = setTimeout(() => setCurrent(null), BANNER_MS)

    // One cooldown per person, whatever the source (face or voice): key = member.id.
    if (settings.audioEnabled) {
      const text = announcementText(
        member,
        settings.announceProfile,
        (r) => t.live.spokenRelation[r],
      )
      announcer.announce(member.id, text, settings.cooldownSeconds * 1000)
    }
  }

  const onTracks = (message: AiTracksMessage) => {
    debug.current.messages++
    debug.current.lastMessageAt = Date.now()
    debug.current.tracksCount = message.tracks.length
    const now = Date.now()
    for (const track of message.tracks) {
      if (track.status === 'known' && track.person_id && personIds.includes(track.person_id)) {
        if (corroborator.seenFace(track.person_id, now)) markVoiceMatch(track.person_id)
      }
    }
    setTracks(message.tracks)
    if (tracksTimer.current) clearTimeout(tracksTimer.current)
    tracksTimer.current = setTimeout(() => setTracks([]), TRACKS_STALE_MS)
  }

  const { status: aiStatus } = useAiEvents({ enabled: active, onEvent, onTracks, personIds })
  const faces = useMemo(
    () =>
      active
        ? tracksToDetections(tracks, members, (r) => t.relationships[r]).map((d) =>
            d.personId && voiceMatched.has(d.personId) ? { ...d, voiceMatch: true } : d,
          )
        : [],
    [active, tracks, members, t, voiceMatched],
  )

  useEffect(() => {
    const timers = matchTimers.current
    const toasts = toastTimers.current
    return () => {
      if (bannerTimer.current) clearTimeout(bannerTimer.current)
      if (tracksTimer.current) clearTimeout(tracksTimer.current)
      timers.forEach(clearTimeout)
      toasts.forEach(clearTimeout)
    }
  }, [])

  const getDebugStats = useCallback(() => debug.current, [])

  const start = useCallback(() => {
    getSpeech().unlock()
    setActive(true)
  }, [])

  const stop = useCallback(() => {
    setActive(false)
    setCurrent(null)
    setTracks([])
    setVoiceToasts([])
    toastTimers.current.forEach(clearTimeout)
    toastTimers.current.clear()
    setVoiceMatched(new Set())
    matchTimers.current.forEach(clearTimeout)
    matchTimers.current.clear()
    corroborator.reset()
    getSpeech().cancel()
    announcer.reset()
  }, [announcer, corroborator])

  const enableSound = useCallback(() => {
    getSpeech().unlock(t.live.soundOn) // audible warm-up, inside the tap handler
    if (!settings.audioEnabled) updateSettings.mutate({ audioEnabled: true })
    setActive(true)
  }, [t, settings.audioEnabled, updateSettings])

  const value: LiveSession = {
    active,
    start,
    stop,
    player,
    aiStatus,
    current,
    recent,
    voiceToasts,
    faces,
    audioEnabled: settings.audioEnabled,
    audioUnlocked,
    enableSound,
    circleSize: members.length,
    getDebugStats,
  }

  return <LiveSessionContext value={value}>{children}</LiveSessionContext>
}
