import type { ReactNode } from 'react'
import { useT } from '@/shared/i18n'
import { Alert } from './Alert'
import { Button } from './Button'
import { Dialog } from './Dialog'

interface ConfirmDialogProps {
  open: boolean
  title: string
  children: ReactNode
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
  danger?: boolean
  loading?: boolean
  error?: string | undefined
}

/** Destructive or important confirmation. Cancel is the safe choice and gets the focus. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  danger = false,
  loading = false,
  error,
}: ConfirmDialogProps) {
  const t = useT()
  return (
    <Dialog open={open} onClose={onCancel} title={title}>
      <div className="text-[0.9375rem] text-ink-2">{children}</div>
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-col gap-3">
        <Button
          variant={danger ? 'danger' : 'primary'}
          size="lg"
          fullWidth
          loading={loading}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
        <Button
          variant="glass"
          size="lg"
          fullWidth
          onClick={onCancel}
          disabled={loading}
          data-autofocus
        >
          {t.common.cancel}
        </Button>
      </div>
    </Dialog>
  )
}
