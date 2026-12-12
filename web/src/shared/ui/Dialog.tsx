import { useEffect, useId, useRef, type ReactNode } from 'react'

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}

/**
 * Native <dialog> as a bottom sheet (reachable with the thumb). showModal() gives focus
 * trapping, Escape to close and an inert background for free.
 */
export function Dialog({ open, onClose, title, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      // initial focus: the element marked data-autofocus (e.g. Cancel), else the browser's choice
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        // click on the backdrop (outside the content box) closes
        if (e.target === e.currentTarget) onClose()
      }}
      className="mx-auto mt-auto mb-0 w-full max-w-lg rounded-t-[28px] glass-strong p-0 text-ink backdrop:bg-ink/30 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex flex-col gap-4 px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <span aria-hidden className="mx-auto -mt-2 h-1.5 w-10 rounded-full bg-ink/15" />
        <h2 id={titleId} className="text-xl font-bold">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  )
}
