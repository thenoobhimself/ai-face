import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'
import { SearchIcon } from './icons'

interface SearchInputProps extends Omit<ComponentProps<'input'>, 'type' | 'onChange'> {
  /** accessible name (the placeholder is not a label) */
  label: string
  value: string
  onChange: (value: string) => void
}

/** Glass search field, 48px tall, magnifier on the left. */
export function SearchInput({ label, value, onChange, className, ...rest }: SearchInputProps) {
  return (
    <div className={cn('relative', className)}>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-subtle" />
      <input
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        enterKeyHint="search"
        autoComplete="off"
        className="min-h-12 w-full rounded-btn glass pr-4 pl-11 text-[0.9375rem] text-ink placeholder:text-ink-subtle focus:border-accent"
        {...rest}
      />
    </div>
  )
}
