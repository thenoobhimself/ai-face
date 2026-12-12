import { useId } from 'react'
import { useT } from '@/shared/i18n'
import { getSpeech } from '@/shared/speech'
import { SpeakerIcon, SpeakerOffIcon } from '@/shared/ui/icons'

interface SpeakerToggleProps {
  enabled: boolean
  onChange: (enabled: boolean) => void
}

/** Small round glass button over the video: voice announcements on/off. */
export function SpeakerToggle({ enabled, onChange }: SpeakerToggleProps) {
  const t = useT()
  const hintId = useId()
  const supported = getSpeech().supported
  return (
    <>
      <button
        type="button"
        aria-label={t.live.audioToggle}
        aria-pressed={enabled && supported}
        aria-describedby={supported ? undefined : hintId}
        disabled={!supported}
        onClick={() => onChange(!enabled)}
        className="grid size-12 place-items-center rounded-full glass-strong text-ink transition active:scale-95 disabled:opacity-60"
      >
        {enabled && supported ? (
          <SpeakerIcon className="size-[22px]" />
        ) : (
          <SpeakerOffIcon className="size-[22px]" />
        )}
      </button>
      {!supported && (
        <span id={hintId} className="sr-only">
          {t.live.speechUnsupported}
        </span>
      )}
    </>
  )
}
