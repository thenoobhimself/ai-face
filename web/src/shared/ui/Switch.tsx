import { SettingRow } from './SettingRow'

interface SwitchProps {
  label: string
  hint?: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}

/** Legacy name: a SettingRow whose whole row is the switch. */
export function Switch({ label, hint, checked, onChange, disabled = false }: SwitchProps) {
  return <SettingRow label={label} hint={hint} toggle={{ checked, onChange, disabled }} />
}
