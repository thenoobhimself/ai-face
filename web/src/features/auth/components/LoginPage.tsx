import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { errorCode } from '@/services'
import { DEMO_CREDENTIALS } from '@/services/demo'
import { env } from '@/shared/config/env'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { Alert, Button, ButtonLink, Page, PasswordField, TextField } from '@/shared/ui'
import { useSignIn } from '../api/session'
import { useSafeNext } from '../hooks/useSafeNext'
import { focusFirstError, validate, validators } from '../lib/validation'

const FIELDS = ['email', 'password'] as const
type Field = (typeof FIELDS)[number]

export function LoginPage() {
  const t = useT()
  const navigate = useNavigate()
  const next = useSafeNext()
  const signIn = useSignIn()
  const v = validators(t)

  const [values, setValues] = useState<Record<Field, string>>({ email: '', password: '' })
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})

  const set = (field: Field) => (e: { target: { value: string } }) => {
    setValues((prev) => ({ ...prev, [field]: e.target.value }))
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const goNext = () => void navigate(next, { replace: true })

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const found = validate(values, { email: v.email, password: v.passwordRequired })
    setErrors(found)
    if (Object.keys(found).length > 0) {
      focusFirstError(e.currentTarget, FIELDS, found)
      return
    }
    signIn.mutate({ email: values.email.trim(), password: values.password }, { onSuccess: goNext })
  }

  return (
    <Page title={t.auth.loginTitle}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
        <TextField
          name="email"
          label={t.form.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={values.email}
          onChange={set('email')}
          error={errors.email}
        />
        <PasswordField
          name="password"
          label={t.form.password}
          autoComplete="current-password"
          value={values.password}
          onChange={set('password')}
          error={errors.password}
        />
        {signIn.isError && <Alert>{t.errors.service[errorCode(signIn.error)]}</Alert>}
        <Button type="submit" size="lg" fullWidth loading={signIn.isPending}>
          {t.auth.login}
        </Button>
      </form>

      {env.dataAdapter === 'mock' && (
        <div className="flex flex-col gap-2 rounded-3xl border-2 border-dashed border-border p-4">
          <Button
            variant="secondary"
            fullWidth
            disabled={signIn.isPending}
            onClick={() => signIn.mutate(DEMO_CREDENTIALS, { onSuccess: goNext })}
          >
            {t.auth.demoLogin}
          </Button>
          <p className="text-center text-sm text-ink-muted">
            {t.auth.demoHint(DEMO_CREDENTIALS.email, DEMO_CREDENTIALS.password)}
          </p>
        </div>
      )}

      <p className="flex flex-wrap items-center gap-2 text-ink-muted">
        {t.auth.noAccount}
        <ButtonLink to={paths.register} variant="ghost">
          {t.auth.goRegister}
        </ButtonLink>
      </p>
    </Page>
  )
}
