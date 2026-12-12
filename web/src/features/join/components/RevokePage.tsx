import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { errorCode } from '@/services'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { Alert, Button, Page, TextField } from '@/shared/ui'
import { useRevokeConsent } from '../api/join'

/** Public: a guest withdraws consent with the code from their revoke link (#fragment). */
export function RevokePage() {
  const t = useT()
  const { hash } = useLocation()
  const navigate = useNavigate()
  const revoke = useRevokeConsent()
  const [code, setCode] = useState(() => decodeURIComponent(hash.replace(/^#/, '')))
  const [error, setError] = useState<string>()

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const value = code.trim()
    if (value === '') return setError(t.form.required)
    revoke.mutate(value, {
      // drop the code from the address bar / history
      onSuccess: () => void navigate(paths.revoke(), { replace: true }),
    })
  }

  if (revoke.isSuccess) {
    return (
      <Page title={t.revoke.title}>
        <Alert tone="success">{t.revoke.done}</Alert>
      </Page>
    )
  }

  return (
    <Page title={t.revoke.title}>
      <p className="text-ink-muted">{t.revoke.intro}</p>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
        <TextField
          name="code"
          label={t.revoke.code}
          hint={t.revoke.codeHint}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={code}
          onChange={(e) => {
            setCode(e.target.value)
            setError(undefined)
          }}
          error={error}
        />
        {revoke.isError && (
          <Alert>
            {errorCode(revoke.error) === 'not_found'
              ? t.revoke.notFound
              : t.errors.service[errorCode(revoke.error)]}
          </Alert>
        )}
        <Button type="submit" variant="danger" size="lg" fullWidth loading={revoke.isPending}>
          {t.revoke.confirm}
        </Button>
      </form>
    </Page>
  )
}
