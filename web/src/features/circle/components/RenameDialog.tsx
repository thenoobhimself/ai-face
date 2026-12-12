import { useState, type FormEvent } from 'react'
import { errorCode, MAX_NAME_LENGTH, type CircleMember } from '@/services'
import { useT } from '@/shared/i18n'
import { Alert, Button, Dialog, TextField } from '@/shared/ui'
import { useRenameMember } from '../api/circle'

interface RenameDialogProps {
  member: CircleMember
  onClose: () => void
}

/** Mounted only while open, so its state starts fresh for each member. */
export function RenameDialog({ member, onClose }: RenameDialogProps) {
  const t = useT()
  const rename = useRenameMember()
  const [name, setName] = useState(member.displayName)
  const [error, setError] = useState<string>()

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (trimmed === '') return setError(t.form.required)
    if (trimmed.length > MAX_NAME_LENGTH) return setError(t.form.tooLong(MAX_NAME_LENGTH))
    if (trimmed === member.displayName) return onClose()
    rename.mutate({ memberId: member.id, displayName: trimmed }, { onSuccess: onClose })
  }

  return (
    <Dialog open onClose={onClose} title={t.circle.renameTitle}>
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
        {rename.isError && <Alert>{t.errors.service[errorCode(rename.error)]}</Alert>}
        <Button type="submit" size="lg" fullWidth loading={rename.isPending}>
          {t.common.save}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          onClick={onClose}
          disabled={rename.isPending}
        >
          {t.common.cancel}
        </Button>
      </form>
    </Dialog>
  )
}
