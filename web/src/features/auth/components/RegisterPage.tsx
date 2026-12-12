import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { errorCode, MAX_NAME_LENGTH } from '@/services'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { Alert, Button, ButtonLink, Page, PasswordField, TextField } from '@/shared/ui'
import { useSignUp } from '../api/session'
import { focusFirstError, validate, validators } from '../lib/validation'

const FIELDS = ['displayName', 'email', 'password'] as const
type Field = (typeof FIELDS)[number]

export function RegisterPage() {
  const t = useT()
  const navigate = useNavigate()
  const signUp = useSignUp()
  const v = validators(t)

  const [values, setValues] = useState<Record<Field, string>>({
    displayName: '',
    email: '',
    password: '',
  })
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})

  const set = (field: Field) => (e: { target: { value: string } }) => {
    setValues((prev) => ({ ...prev, [field]: e.target.value }))
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const found = validate(values, {
      displayName: v.displayName,
      email: v.email,
      password: v.newPassword,
    })
    setErrors(found)
    if (Object.keys(found).length > 0) {
      focusFirstError(e.currentTarget, FIELDS, found)
      return
    }
    signUp.mutate(
      {
        displayName: values.displayName.trim(),
        email: values.email.trim(),
        password: values.password,
      },
      { onSuccess: () => void navigate(paths.home, { replace: true }) },
    )
  }

  return (
    <Page title={t.auth.registerTitle}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
        <TextField
          name="displayName"
          label={t.form.displayName}
          hint={t.form.displayNameHint}
          autoComplete="given-name"
          maxLength={MAX_NAME_LENGTH}
          value={values.displayName}
          onChange={set('displayName')}
          error={errors.displayName}
        />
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
          hint={t.form.passwordHint}
          autoComplete="new-password"
          value={values.password}
          onChange={set('password')}
          error={errors.password}
        />
        {signUp.isError && <Alert>{t.errors.service[errorCode(signUp.error)]}</Alert>}
        <Button type="submit" size="lg" fullWidth loading={signUp.isPending}>
          {t.auth.register}
        </Button>
      </form>
      <p className="flex flex-wrap items-center gap-2 text-ink-muted">
        {t.auth.haveAccount}
        <ButtonLink to={paths.login} variant="ghost">
          {t.auth.goLogin}
        </ButtonLink>
      </p>
    </Page>
  )
}
