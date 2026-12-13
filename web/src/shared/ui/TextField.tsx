import { useId, type ComponentProps, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'

export interface TextFieldProps extends Omit<ComponentProps<'input'>, 'id'> {
  label: string
  hint?: string | undefined
  error?: string | undefined
  /** element rendered inside the field, on the right (e.g. show-password button) */
  trailing?: ReactNode
}

/** Labelled input: 56px tall, hint + error linked with aria-describedby. */
export function TextField({ label, hint, error, trailing, className, ...rest }: TextFieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[0.9375rem] font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'min-h-14 w-full rounded-btn border bg-white px-4 text-base text-ink placeholder:text-ink-subtle',
            error
              ? 'border-2 border-danger'
              : 'border-border-strong focus:border-2 focus:border-accent',
            trailing !== undefined && 'pr-16',
          )}
          {...rest}
        />
        {trailing !== undefined && (
          <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>
        )}
      </div>
      {hint && (
        <p id={hintId} className="text-[0.8125rem] text-ink-2">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-[0.8125rem] font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
