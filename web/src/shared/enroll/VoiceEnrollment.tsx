import { useMutation } from '@tanstack/react-query'
import { errorCode, isServiceError } from '@/services'
import { useT } from '@/shared/i18n'
import { Alert, Button, Card } from '@/shared/ui'
import { AiEnrollError, enrollVoice } from './aiEnrollClient'
import { useVoiceRecorder } from './useVoiceRecorder'

interface VoiceEnrollmentProps {
  /** Ticket for POST /ai/enroll/voice (guest voice ticket, or a fresh wearer ticket). */
  getTicket: () => Promise<string>
  onDone: () => void
  onSkip?: () => void
  skipLabel?: string
  seconds?: number
}

/**
 * Guided voice recording (read a short text for ~15 s) -> upload -> quality feedback.
 * The recording is a Blob in memory: dropped after upload, on retry and on unmount.
 */
export function VoiceEnrollment({
  getTicket,
  onDone,
  onSkip,
  skipLabel,
  seconds = 15,
}: VoiceEnrollmentProps) {
  const t = useT()
  const v = t.enroll.voice
  const { state, start, reset } = useVoiceRecorder(seconds)
  const upload = useMutation({
    mutationFn: async (audio: Blob) => enrollVoice(await getTicket(), audio),
  })

  const errorText = (() => {
    const e = upload.error
    if (!e) return null
    if (e instanceof AiEnrollError) {
      if (e.code === 'voice_rejected') return v.reasons[e.reason ?? 'other']
      return t.enroll.errors[e.code]
    }
    return isServiceError(e) ? t.errors.service[errorCode(e)] : t.errors.generic
  })()

  if (upload.isSuccess) {
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="success">{v.success}</Alert>
        <Button size="lg" fullWidth onClick={onDone}>
          {v.continue}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-2">
        <p className="text-ink-muted">{v.instructions(seconds)}</p>
        <p className="text-lg leading-relaxed font-semibold">« {v.text} »</p>
      </Card>

      {state.status === 'recording' && (
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className="text-center text-lg font-bold">{v.recording(seconds - state.elapsed)}</p>
          <div
            role="progressbar"
            aria-label={v.progress}
            aria-valuemin={0}
            aria-valuemax={seconds}
            aria-valuenow={state.elapsed}
            className="h-3 overflow-hidden rounded-full bg-surface-2"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300"
              style={{ width: `${(state.elapsed / seconds) * 100}%` }}
            />
          </div>
          <Button variant="secondary" fullWidth onClick={reset}>
            {v.cancel}
          </Button>
        </div>
      )}

      {state.status === 'error' && <Alert tone="info">{v.micError[state.error]}</Alert>}
      {errorText && <Alert>{errorText}</Alert>}

      {(state.status === 'idle' || state.status === 'error') && (
        <Button size="lg" fullWidth onClick={() => void start()}>
          {v.start}
        </Button>
      )}

      {state.status === 'done' && (
        <>
          <p className="text-center font-semibold">{v.recorded}</p>
          <Button
            size="lg"
            fullWidth
            loading={upload.isPending}
            onClick={() => upload.mutate(state.audio)}
          >
            {v.send}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            disabled={upload.isPending}
            onClick={() => {
              upload.reset()
              reset()
            }}
          >
            {v.retry}
          </Button>
        </>
      )}

      {onSkip && state.status !== 'recording' && (
        <Button variant="secondary" fullWidth disabled={upload.isPending} onClick={onSkip}>
          {skipLabel ?? v.skip}
        </Button>
      )}
    </div>
  )
}
