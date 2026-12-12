import { MAX_NAME_LENGTH } from '@/services'
import type { Messages } from '@/shared/i18n'

/** Field validators. Return a French error message, or undefined when valid. */
export type Validator = (value: string) => string | undefined

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const MIN_PASSWORD_LENGTH = 8

export function validators(t: Messages) {
  return {
    email: (v: string) =>
      v.trim() === '' ? t.form.required : EMAIL_RE.test(v.trim()) ? undefined : t.form.invalidEmail,
    passwordRequired: (v: string) => (v === '' ? t.form.required : undefined),
    newPassword: (v: string) =>
      v === ''
        ? t.form.required
        : v.length < MIN_PASSWORD_LENGTH
          ? t.form.passwordTooShort
          : undefined,
    displayName: (v: string) =>
      v.trim() === ''
        ? t.form.required
        : v.trim().length > MAX_NAME_LENGTH
          ? t.form.tooLong(MAX_NAME_LENGTH)
          : undefined,
  } satisfies Record<string, Validator>
}

/** Runs validators; returns only the failing fields. */
export function validate<K extends string>(
  values: Record<K, string>,
  rules: Record<K, Validator>,
): Partial<Record<K, string>> {
  const errors: Partial<Record<K, string>> = {}
  for (const key of Object.keys(rules) as K[]) {
    const message = rules[key](values[key])
    if (message) errors[key] = message
  }
  return errors
}

/** Moves focus to the first invalid field (screen readers then read its error). */
export function focusFirstError(
  form: HTMLFormElement,
  fields: readonly string[],
  errors: Record<string, unknown>,
) {
  const first = fields.find((f) => errors[f])
  const el = first ? form.elements.namedItem(first) : null
  if (el instanceof HTMLElement) el.focus()
}
