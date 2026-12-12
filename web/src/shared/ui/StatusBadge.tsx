import { StatusPill, type StatusTone } from './StatusPill'

interface StatusBadgeProps {
  tone: StatusTone
  label: string
  pulse?: boolean
  className?: string
}

/** Legacy name kept for existing screens: renders a StatusPill. */
export function StatusBadge(props: StatusBadgeProps) {
  return <StatusPill {...props} />
}
