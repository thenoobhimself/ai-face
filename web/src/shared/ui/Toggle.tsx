import { cn } from '@/shared/lib/cn'

interface ToggleProps {
  /** accessible name (use SettingRow for a labelled row) */
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}

/** Standalone iOS-like switch: 51×31 visual, 48px touch target. */
export function Toggle({ label, checked, onChange, disabled = false }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="grid min-h-12 min-w-12 shrink-0 place-items-center rounded-full disabled:opacity-50"
    >
      <ToggleTrack checked={checked} />
    </button>
  )
}

/** The visual part only (decorative), shared with SettingRow. */
export function ToggleTrack({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full p-0.5 transition-colors',
        checked ? 'bg-accent' : 'bg-ink-faint/45',
      )}
    >
      <span
        className={cn(
          'size-[27px] rounded-full bg-white shadow-[0_2px_6px_rgb(27_31_42/0.2)] transition-transform',
          checked && 'translate-x-5',
        )}
      />
    </span>
  )
}
