import { Spinner } from '@/shared/ui'

export function FullScreenSpinner() {
  return (
    <div className="grid min-h-dvh place-items-center text-accent">
      <Spinner size="lg" />
    </div>
  )
}
