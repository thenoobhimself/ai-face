import { useEffect, useState } from 'react'
import { useT } from '@/shared/i18n'
import { getSpeech } from '@/shared/speech'
import { Button, GlassCard } from '@/shared/ui'
import { useLiveSession, type LiveDebugStats } from '../components/liveSessionContext'

/** Subset of GET /ai/health used here (operational numbers only). */
interface AiHealth {
  media?: { state?: string; source?: string; audio?: boolean }
  face?: { known?: number }
  voice?: { known?: number }
  stats?: { face_fps?: number; audio_chunks_per_s?: number }
}

const HEALTH_URL = '/ai/health'

/**
 * DEV ONLY (`?debug=1`): live numbers for each link of the chain, so it is obvious
 * where it breaks: video, AI socket, messages, faces, last event, circle, AI stream.
 */
export function LiveDebugPanel() {
  const t = useT()
  const d = t.live.debug
  const session = useLiveSession()
  const [sample, setSample] = useState<{ stats: LiveDebugStats; rate: number; now: number }>({
    stats: { messages: 0, lastMessageAt: null, tracksCount: 0, lastEvent: null },
    rate: 0,
    now: 0,
  })
  const [health, setHealth] = useState<AiHealth | null | 'error'>(null)

  // Sample the mutable stats once a second (no re-render per message).
  const { getDebugStats } = session
  useEffect(() => {
    let last = getDebugStats().messages
    const tick = () => {
      const stats = { ...getDebugStats() }
      setSample({ stats, rate: stats.messages - last, now: Date.now() })
      last = stats.messages
    }
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [getDebugStats])

  useEffect(() => {
    let cancelled = false
    const poll = async () => {
      try {
        const res = await fetch(HEALTH_URL, { cache: 'no-store' })
        const body = res.ok ? ((await res.json()) as AiHealth) : 'error'
        if (!cancelled) setHealth(body)
      } catch {
        if (!cancelled) setHealth('error')
      }
    }
    void poll()
    const id = setInterval(() => void poll(), 2000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  const { player, aiStatus, circleSize } = session
  const { stats: debug, rate, now } = sample
  const ev = debug.lastEvent
  const h = health === 'error' || health === null ? null : health
  const rows: [string, string][] = [
    [d.video, t.status[player.status] + (player.failure ? ` (${player.failure})` : '')],
    [d.aiSocket, t.live.ai[aiStatus]],
    [d.rate, String(rate)],
    [d.lastAge, debug.lastMessageAt ? d.ageMs(now - debug.lastMessageAt) : d.never],
    [d.tracks, String(debug.tracksCount)],
    [
      d.lastEvent,
      ev
        ? `${ev.type} ${ev.personId} ${ev.confidence.toFixed(2)}${ev.accepted ? '' : ` (${d.rejected})`}`
        : d.none,
    ],
    [d.circle, String(circleSize)],
    [
      d.aiStream,
      health === 'error'
        ? d.aiUnreachable
        : `${h?.media?.state ?? '…'} (${h?.media?.source ?? '?'}, ${d.audio} ${h?.media?.audio ? d.yes : d.no})`,
    ],
    [d.faceFps, String(h?.stats?.face_fps ?? '…')],
    [d.audioRate, String(h?.stats?.audio_chunks_per_s ?? '…')],
    [d.known, `${h?.face?.known ?? '…'} / ${h?.voice?.known ?? '…'}`],
  ]

  return (
    <GlassCard strong padding="sm" className="w-72 text-xs">
      <h2 className="mb-2 text-sm font-bold">{d.title}</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-2">{label}</dt>
            <dd className="text-right font-mono break-all">{value}</dd>
          </div>
        ))}
      </dl>
      <Button
        variant="glass"
        fullWidth
        className="mt-3"
        onClick={() => {
          const speech = getSpeech()
          speech.unlock()
          speech.speak(d.testPhrase)
        }}
      >
        {d.testVoice}
      </Button>
    </GlassCard>
  )
}
