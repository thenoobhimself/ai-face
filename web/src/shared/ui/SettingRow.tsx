import { useId, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { ToggleTrack } from './Toggle'

interface BaseProps {
  label: string
  hint?: string | undefined
  className?: string
}

type SettingRowProps = BaseProps &
  (
    | {
        /** the whole row is the switch (≥ 64px touch target) */
        toggle: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }
        trailing?: never
      }
    | { toggle?: never; trailing?: ReactNode }
  )

/** A settings line: label + hint on the left, a toggle or any control on the right. */
export function SettingRow({ label, hint, toggle, trailing, className }: SettingRowProps) {
  const id = useId()
  const text = (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[0.9375rem] font-semibold text-ink">{label}</span>
      {hint && (
        <span id={`${id}-hint`} className="text-[0.8125rem] text-ink-2">
          {hint}
        </span>
      )}
    </span>
  )
  const row = 'flex min-h-16 w-full items-center justify-between gap-4 py-2 text-left'

  if (toggle) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={toggle.checked}
        aria-describedby={hint ? `${id}-hint` : undefined}
        disabled={toggle.disabled}
        onClick={() => toggle.onChange(!toggle.checked)}
        className={cn(row, 'rounded-xl disabled:opacity-50', className)}
      >
        {text}
        <ToggleTrack checked={toggle.checked} />
      </button>
    )
  }
  return (
    <div className={cn(row, className)}>
      {text}
      {trailing}
    </div>
  )
}
