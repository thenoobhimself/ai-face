import { useState, type FormEvent } from 'react'
import { MAX_NAME_LENGTH, RELATIONSHIPS, type Relationship } from '@/services'
import { useT } from '@/shared/i18n'
import { Alert, Button, RadioCardGroup, TextField } from '@/shared/ui'

export interface Identity {
  displayName: string
  relationship: Relationship | null
}

interface IdentityStepProps {
  inviterName: string
  initial: Identity
  onSubmit: (identity: { displayName: string; relationship: Relationship }) => void
}

export function IdentityStep({ inviterName, initial, onSubmit }: IdentityStepProps) {
  const t = useT()
  const [name, setName] = useState(initial.displayName)
  const [relationship, setRelationship] = useState<Relationship | null>(initial.relationship)
  const [nameError, setNameError] = useState<string>()
  const [relError, setRelError] = useState(false)

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const trimmed = name.trim()
    const nErr =
      trimmed === ''
        ? t.form.required
        : trimmed.length > MAX_NAME_LENGTH
          ? t.form.tooLong(MAX_NAME_LENGTH)
          : undefined
    setNameError(nErr)
    setRelError(relationship === null)
    if (nErr) {
      ;(e.currentTarget.elements.namedItem('displayName') as HTMLInputElement | null)?.focus()
      return
    }
    if (relationship === null) return
    onSubmit({ displayName: trimmed, relationship })
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <TextField
        name="displayName"
        label={t.join.identity.name}
        hint={t.join.identity.nameHint(inviterName)}
        autoComplete="given-name"
        maxLength={MAX_NAME_LENGTH}
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          setNameError(undefined)
        }}
        error={nameError}
      />
      <RadioCardGroup
        legend={t.join.identity.relationship(inviterName)}
        columns={2}
        value={relationship ?? ('' as Relationship)}
        onChange={(r) => {
          setRelationship(r)
          setRelError(false)
        }}
        options={RELATIONSHIPS.map((r) => ({ value: r, label: t.relationships[r] }))}
      />
      {relError && <Alert>{t.form.required}</Alert>}
      <Button type="submit" size="lg" fullWidth>
        {t.common.continue}
      </Button>
    </form>
  )
}
