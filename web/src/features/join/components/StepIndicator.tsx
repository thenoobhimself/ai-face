import { useT } from '@/shared/i18n'

export function StepIndicator({ step, total }: { step: number; total: number }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-ink-muted">{t.join.stepOf(step, total)}</p>
      <div
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={step}
        aria-label={t.join.stepOf(step, total)}
        className="h-2 overflow-hidden rounded-full bg-surface-2"
      >
        <div
          className="h-full rounded-full bg-accent"
          style={{ width: `${(step / total) * 100}%` }}
        />
      </div>
    </div>
  )
}
