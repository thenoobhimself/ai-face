import { useState } from 'react'
import { errorCode, MAX_NOTE_LENGTH, MAX_NOTES, type CircleMember } from '@/services'
import { useT } from '@/shared/i18n'
import { Alert, Card } from '@/shared/ui'
import { useUpdateMember } from '../api/circle'

const pad = (notes: readonly string[] = []) =>
  Array.from({ length: MAX_NOTES }, (_, i) => notes[i] ?? '')

/** "Fiche mémo": 3 short lines edited inline, saved when a line loses focus (or on Enter). */
export function MemberNotes({ member }: { member: CircleMember }) {
  const t = useT()
  const update = useUpdateMember()
  const [lines, setLines] = useState(() => pad(member.notes))
  const [saved, setSaved] = useState(false)

  const save = () => {
    const next = lines.map((l) => l.trim()).filter((l) => l !== '')
    const current = member.notes ?? []
    if (next.length === current.length && next.every((n, i) => n === current[i])) return
    setSaved(false)
    update.mutate(
      { memberId: member.id, patch: { notes: next } },
      {
        onSuccess: (m) => {
          setLines(pad(m.notes))
          setSaved(true)
        },
      },
    )
  }

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="notes-title" className="text-lg font-bold">
          {t.circle.notesTitle}
        </h2>
        <span role="status" className="text-[0.8125rem] text-ink-2">
          {update.isPending ? t.circle.notesSaving : saved ? t.circle.notesSaved : ''}
        </span>
      </div>
      <p id="notes-hint" className="-mt-2 text-[0.875rem] text-ink-2">
        {t.circle.notesHint}
      </p>
      <div role="group" aria-labelledby="notes-title" className="flex flex-col gap-2">
        {lines.map((line, i) => (
          <input
            key={i}
            type="text"
            name={`note-${i + 1}`}
            aria-label={t.circle.noteLabel(i + 1)}
            aria-describedby="notes-hint"
            autoComplete="off"
            enterKeyHint="done"
            maxLength={MAX_NOTE_LENGTH}
            placeholder={i === 0 ? t.circle.notePlaceholder : undefined}
            value={line}
            onChange={(e) => {
              const value = e.target.value
              setLines((prev) => prev.map((l, j) => (j === i ? value : l)))
              setSaved(false)
            }}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            className="min-h-12 w-full rounded-btn border border-border-strong bg-white px-4 text-base text-ink placeholder:text-ink-subtle"
          />
        ))}
      </div>
      {update.isError && <Alert>{t.errors.service[errorCode(update.error)]}</Alert>}
    </Card>
  )
}
