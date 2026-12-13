import { Mic } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useT } from '@/shared/i18n'

/** Listening lasts exactly this long (seconds) before the "coming soon" message. */
const LISTEN_SECONDS = 8

const RING_SIZE = 96
const RING_STROKE = 8
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

type VoiceState = { step: 'idle' } | { step: 'listening'; left: number } | { step: 'done' }

const secondaryButton =
  'inline-flex min-h-11 items-center justify-center rounded-btn border border-border bg-white px-6 text-[0.9375rem] font-semibold text-ink transition hover:bg-bg active:scale-[0.98]'
const primaryButton =
  'inline-flex min-h-11 items-center justify-center rounded-btn bg-accent px-6 text-[0.9375rem] font-semibold text-accent-ink transition hover:bg-accent-hover active:scale-[0.98]'

/**
 * Home: UI-only prototype of voice recognition (no microphone, no audio, no AI call).
 * idle -> listening (8 s ring) -> done ("Bientôt disponible") -> idle.
 * The timer lives here and is cleared on cancel and unmount (leaving Home).
 */
export function VoicePrototypeCard() {
  const t = useT()
  const v = t.home.voice
  const [state, setState] = useState<VoiceState>({ step: 'idle' })
  const focusRef = useRef<HTMLButtonElement>(null)
  const previousStep = useRef(state.step)
  const listening = state.step === 'listening'

  // One tick per second while listening; cleared on cancel / done / unmount.
  useEffect(() => {
    if (!listening) return
    const id = setInterval(() => {
      setState((s) =>
        s.step !== 'listening' ? s : s.left <= 1 ? { step: 'done' } : { ...s, left: s.left - 1 },
      )
    }, 1000)
    return () => clearInterval(id)
  }, [listening])

  // Keyboard users keep the focus: it moves to the button of the new state.
  useEffect(() => {
    if (previousStep.current === state.step) return // first render (and StrictMode re-run)
    previousStep.current = state.step
    focusRef.current?.focus()
  }, [state.step])

  const live =
    state.step === 'listening' ? v.liveListening : state.step === 'done' ? v.liveSoon : ''

  return (
    <section
      aria-label={v.title}
      className="flex min-h-[12.25rem] flex-col items-center justify-center gap-3 rounded-[1.25rem] border border-border bg-white p-[1.125rem] text-center"
    >
      <p aria-live="polite" className="sr-only">
        {live}
      </p>

      {state.step === 'idle' && (
        <>
          <button
            ref={focusRef}
            type="button"
            aria-label={v.button}
            onClick={() => setState({ step: 'listening', left: LISTEN_SECONDS })}
            className="grid size-22 place-items-center rounded-full border-2 border-accent bg-accent-soft text-accent transition active:scale-[0.97]"
          >
            <Mic aria-hidden className="size-9" />
          </button>
          <div className="flex flex-col gap-0.5">
            <p className="text-[0.9375rem] font-bold text-accent-deep">{v.title}</p>
            <p className="text-[0.8125rem] text-ink-2">{v.subtitle}</p>
          </div>
        </>
      )}

      {state.step === 'listening' && (
        <>
          <div className="relative grid size-24 place-items-center">
            <svg
              aria-hidden
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              className="absolute inset-0 size-full -rotate-90"
            >
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                strokeWidth={RING_STROKE}
                className="stroke-accent-soft"
              />
              <circle
                data-testid="voice-ring"
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={RING_LENGTH}
                // Smooth fill over 8 s; reduced motion: no animation, offset per second.
                style={
                  {
                    '--ring-len': RING_LENGTH,
                    strokeDashoffset: (RING_LENGTH * state.left) / LISTEN_SECONDS,
                  } as CSSProperties
                }
                className="animate-voice-ring stroke-accent motion-reduce:animate-none"
              />
            </svg>
            <Mic aria-hidden className="size-[1.875rem] text-accent" />
          </div>
          <div className="flex flex-col gap-0.5">
            <p className="text-base font-bold text-accent-deep">{v.listening(state.left)}</p>
            <p className="text-[0.8125rem] text-ink-2">{v.listeningHint}</p>
          </div>
          <button
            ref={focusRef}
            type="button"
            onClick={() => setState({ step: 'idle' })}
            className={secondaryButton}
          >
            {v.stop}
          </button>
        </>
      )}

      {state.step === 'done' && (
        <>
          <p className="text-[1.0625rem] font-extrabold text-accent-deep">{v.soonTitle}</p>
          <p className="max-w-[17.5rem] text-[0.8125rem] text-ink-2">{v.soonBody}</p>
          <button
            ref={focusRef}
            type="button"
            onClick={() => setState({ step: 'idle' })}
            className={primaryButton}
          >
            {v.ok}
          </button>
        </>
      )}
    </section>
  )
}
