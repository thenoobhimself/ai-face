import { Hourglass } from 'lucide-react'
import { useT } from '@/shared/i18n'
import { Button, GlassCard, Spinner } from '@/shared/ui'
import { CameraIcon } from '@/shared/ui/icons'
import { useLiveSession } from './liveSessionContext'

/** Centered glass message over the pastel background whenever there is no picture. */
export function LiveStatePanel() {
  const t = useT()
  const { active, start, player } = useLiveSession()
  const { status, failure } = player

  return (
    <GlassCard className="flex w-full max-w-sm flex-col items-center gap-3 px-6 py-7 text-center">
      {!active ? (
        <>
          <span
            aria-hidden
            className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent"
          >
            <CameraIcon />
          </span>
          <p className="text-xl font-bold">{t.live.idleTitle}</p>
          <p className="text-[0.9375rem] text-ink-2">{t.live.hint.idle}</p>
          <Button size="lg" fullWidth icon={<CameraIcon />} onClick={start} className="mt-2">
            {t.live.start}
          </Button>
        </>
      ) : status === 'error' ? (
        <>
          <p role="alert" className="text-[1.0625rem] font-semibold text-danger">
            {failure ? t.live.failure[failure] : t.errors.generic}
          </p>
          <Button variant="glass" fullWidth onClick={player.retry}>
            {t.live.retry}
          </Button>
        </>
      ) : status === 'waiting' ? (
        <>
          <Hourglass aria-hidden strokeWidth={2.25} className="size-6 text-warning" />
          <p className="text-xl font-bold">{t.live.waitingTitle}</p>
          <p className="text-[0.9375rem] text-ink-2">{t.live.waitingHint}</p>
        </>
      ) : (
        <>
          <span className="text-accent">
            <Spinner decorative />
          </span>
          <p className="text-[1.0625rem] font-semibold">
            {status === 'reconnecting' ? t.live.hint.reconnecting : t.live.hint.connecting}
          </p>
          {status === 'reconnecting' && failure && (
            <p className="text-[0.875rem] text-ink-2">{t.live.failure[failure]}</p>
          )}
        </>
      )}
    </GlassCard>
  )
}
