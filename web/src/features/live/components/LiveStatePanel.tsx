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
          <p className="text-[15px] text-ink-2">{t.live.hint.idle}</p>
          <Button size="lg" fullWidth icon={<CameraIcon />} onClick={start} className="mt-2">
            {t.live.start}
          </Button>
        </>
      ) : status === 'error' ? (
        <>
          <p role="alert" className="text-[17px] font-semibold text-danger">
            {failure ? t.live.failure[failure] : t.errors.generic}
          </p>
          <Button variant="glass" fullWidth onClick={player.retry}>
            {t.live.retry}
          </Button>
        </>
      ) : status === 'waiting' ? (
        <>
          <span aria-hidden className="relative flex size-3">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-sig-amber opacity-60" />
            <span className="relative inline-flex size-3 rounded-full bg-sig-amber" />
          </span>
          <p className="text-xl font-bold">{t.live.waitingTitle}</p>
          <p className="text-[15px] text-ink-2">{t.live.waitingHint}</p>
        </>
      ) : (
        <>
          <span className="text-accent">
            <Spinner decorative />
          </span>
          <p className="text-[17px] font-semibold">
            {status === 'reconnecting' ? t.live.hint.reconnecting : t.live.hint.connecting}
          </p>
          {status === 'reconnecting' && failure && (
            <p className="text-[14px] text-ink-2">{t.live.failure[failure]}</p>
          )}
        </>
      )}
    </GlassCard>
  )
}
