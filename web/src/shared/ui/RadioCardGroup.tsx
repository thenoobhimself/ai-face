import { useId } from 'react'
import { cn } from '@/shared/lib/cn'

export interface RadioCardOption<T extends string | number> {
  value: T
  label: string
  hint?: string
}

interface RadioCardGroupProps<T extends string | number> {
  legend: string
  options: readonly RadioCardOption<T>[]
  value: T
  onChange: (value: T) => void
  /** grid columns for short labels (e.g. durations) */
  columns?: 1 | 2
}

/** Native radios (keyboard + screen readers for free) styled as large cards. */
export function RadioCardGroup<T extends string | number>({
  legend,
  options,
  value,
  onChange,
  columns = 1,
}: RadioCardGroupProps<T>) {
  const name = useId()
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[15px] font-semibold">{legend}</legend>
      <div className={cn('grid gap-2', columns === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
        {options.map((o) => {
          const id = `${name}-${o.value}`
          const checked = o.value === value
          return (
            <label
              key={o.value}
              htmlFor={id}
              className={cn(
                'flex min-h-14 cursor-pointer items-center gap-3 rounded-btn border px-4 py-3 has-focus-visible:outline-3 has-focus-visible:outline-accent',
                checked ? 'border-accent bg-accent-soft' : 'glass-nested',
              )}
            >
              <input
                id={id}
                type="radio"
                name={name}
                checked={checked}
                onChange={() => onChange(o.value)}
                className="size-5 shrink-0 accent-(--color-accent)"
              />
              <span className="flex flex-col">
                <span className="text-[15px] font-semibold">{o.label}</span>
                {o.hint && <span className="text-[13px] text-ink-2">{o.hint}</span>}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
