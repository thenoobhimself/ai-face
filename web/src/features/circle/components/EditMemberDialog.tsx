import { useState, type FormEvent } from 'react'
import {
  errorCode,
  MAX_NAME_LENGTH,
  RELATIONSHIPS,
  type CircleMember,
  type Relationship,
} from '@/services'
import { useT } from '@/shared/i18n'
import { Alert, Button, Dialog, RadioCardGroup, TextField } from '@/shared/ui'
import { useUpdateMember } from '../api/circle'

interface EditMemberDialogProps {
  member: CircleMember
  onClose: () => void
}

/** Name + relationship. Mounted only while open, so its state starts fresh. */
export function EditMemberDialog({ member, onClose }: EditMemberDialogProps) {
  const t = useT()
  const update = useUpdateMember()
  const [name, setName] = useState(member.displayName)
  const [relationship, setRelationship] = useState<Relationship>(member.relationship)
  const [error, setError] = useState<string>()

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (trimmed === '') return setError(t.form.required)
    if (trimmed.length > MAX_NAME_LENGTH) return setError(t.form.tooLong(MAX_NAME_LENGTH))
    const patch = {
      ...(trimmed !== member.displayName && { displayName: trimmed }),
      ...(relationship !== member.relationship && { relationship }),
    }
    if (Object.keys(patch).length === 0) return onClose()
    update.mutate({ memberId: member.id, patch }, { onSuccess: onClose })
  }

  return (
    <Dialog open onClose={onClose} title={t.circle.editTitle}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <TextField
          name="displayName"
          label={t.circle.newName}
          hint={t.circle.newNameHint}
          autoComplete="off"
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setError(undefined)
          }}
          error={error}
        />
        <RadioCardGroup
          legend={t.circle.relationship}
          columns={2}
          value={relationship}
          onChange={setRelationship}
          options={RELATIONSHIPS.map((r) => ({ value: r, label: t.relationships[r] }))}
        />
        {update.isError && <Alert>{t.errors.service[errorCode(update.error)]}</Alert>}
        <Button type="submit" size="lg" fullWidth loading={update.isPending}>
          {t.common.save}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          onClick={onClose}
          disabled={update.isPending}
        >
          {t.common.cancel}
        </Button>
      </form>
    </Dialog>
  )
}
