import { useState } from 'react'
import { useT } from '@/shared/i18n'
import { Button, Card } from '@/shared/ui'

interface ConsentStepProps {
  inviterName: string
  /** allowVoice: the optional, separate voice box was ticked */
  onAccept: (allowVoice: boolean) => void
  onDecline: () => void
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border-2 border-border bg-surface-2 p-4 has-checked:border-accent">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-6 shrink-0 accent-(--color-accent)"
      />
      <span className="font-semibold">{label}</span>
    </label>
  )
}

/**
 * Explicit, granular consent (biometric data): face + age boxes required, voice optional
 * (its own box, recorded as allow_voice). Nothing pre-ticked.
 */
export function ConsentStep({ inviterName, onAccept, onDecline }: ConsentStepProps) {
  const t = useT()
  const [agree, setAgree] = useState(false)
  const [adult, setAdult] = useState(false)
  const [voice, setVoice] = useState(false)

  return (
    <>
      <Card className="flex flex-col gap-3">
        <p>{t.join.consent.intro}</p>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-ink-muted">
          {t.join.consent.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Card>
      <Checkbox label={t.join.consent.agree(inviterName)} checked={agree} onChange={setAgree} />
      <Checkbox label={t.join.consent.adult} checked={adult} onChange={setAdult} />
      <Checkbox label={t.join.consent.voice(inviterName)} checked={voice} onChange={setVoice} />
      <Button size="lg" fullWidth disabled={!agree || !adult} onClick={() => onAccept(voice)}>
        {t.join.consent.accept}
      </Button>
      <Button variant="secondary" size="lg" fullWidth onClick={onDecline}>
        {t.join.consent.decline}
      </Button>
    </>
  )
}
