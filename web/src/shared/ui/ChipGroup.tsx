import { Chip } from './Chip'

export interface ChipOption<T extends string> {
  value: T
  label: string
}

interface ChipGroupProps<T extends string> {
  /** accessible name of the group (e.g. "Filtrer par lien") */
  label: string
  options: readonly ChipOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

/** Single-choice filter chips. Toggle buttons (aria-pressed) in a labelled group. */
export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: ChipGroupProps<T>) {
  return (
    <div role="group" aria-label={label} className={className}>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1.5">
        {options.map((o) => (
          <Chip
            key={o.value}
            active={o.value === value}
            pressed={o.value === value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </Chip>
        ))}
      </div>
    </div>
  )
}
