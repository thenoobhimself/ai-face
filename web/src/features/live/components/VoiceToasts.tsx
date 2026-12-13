import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { signatureStyles } from '@/shared/ui'
import type { Recognition } from '../lib/recognition'

/**
 * "🎙 Sami parle · Famille" toasts at the top centre, one per current speaker (max 2,
 * newest on top). Each slides in, stays ~4 s and fades out (CSS animation; static under
 * prefers-reduced-motion, removed by the live session after the same delay). Works even
 * when the speaker is not in view ("person behind me").
 */
export function VoiceToasts({ toasts }: { toasts: readonly Recognition[] }) {
  const t = useT()
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center gap-2">
      {toasts.map((r) => {
        const s = signatureStyles[r.member.color]
        return (
          <p
            key={r.id}
            className="flex min-h-11 animate-voice-toast items-center gap-2 rounded-full border border-white bg-white/80 px-4 py-2 text-[0.9375rem] text-ink shadow-glass backdrop-blur-md motion-reduce:animate-none"
          >
            <span aria-hidden>🎙</span>
            <span className={cn('size-2.5 shrink-0 rounded-full', s.dot)} aria-hidden />
            <span className="font-bold">{t.live.voiceSpeaking(r.member.displayName)}</span>
            <span className="text-ink-2">
              <span className="sr-only">, </span>
              {t.relationships[r.member.relationship]}
            </span>
          </p>
        )
      })}
    </div>
  )
}
