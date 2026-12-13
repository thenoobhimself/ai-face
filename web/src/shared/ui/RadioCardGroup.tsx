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
      <legend className="mb-2 text-[0.9375rem] font-semibold">{legend}</legend>
      <div className={cn('grid gap-2', columns === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
        {options.map((o) => {
          const id = `${name}-${o.value}`
          const checked = o.value === value
          return (
            <label
              key={o.value}
              htmlFor={id}
              className={cn(
                'flex min-h-14 cursor-pointer items-center gap-3 rounded-btn border-2 px-4 py-3 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
                checked ? 'border-accent bg-accent-soft' : 'border-border bg-white',
              )}
            >
              <input
                id={id}
                type="radio"
                name={name}
                checked={checked}
                onChange={() => onChange(o.value)}
                // Unselected: empty ring. Selected: teal ring + teal centre dot.
                className="grid size-6 shrink-0 appearance-none place-content-center rounded-full border-2 border-ink-2 bg-transparent before:size-3 before:scale-0 before:rounded-full before:bg-accent before:transition-transform checked:border-accent checked:before:scale-100 focus-visible:outline-none motion-reduce:before:transition-none"
              />
              <span className="flex flex-col">
                <span className="text-[0.9375rem] font-semibold">{o.label}</span>
                {o.hint && <span className="text-[0.8125rem] text-ink-2">{o.hint}</span>}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
