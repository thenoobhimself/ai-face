/**
 * Captures the browser install prompt (Chrome/Edge/Android) as early as possible: the
 * event fires once, often before any screen that offers "Install" is mounted.
 * Import this module from main.tsx. iOS has no prompt: show manual instructions instead.
 */
import { useSyncExternalStore } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export interface InstallState {
  /** the app runs as an installed PWA */
  installed: boolean
  /** a native install prompt is available */
  canPrompt: boolean
  /** iPhone/iPad Safari: install is manual (Share > Add to Home Screen) */
  isIos: boolean
}

let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function detectIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

let state: InstallState = { installed: isStandalone(), canPrompt: false, isIos: detectIos() }

function update(patch: Partial<InstallState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // we show our own button
    deferred = e as BeforeInstallPromptEvent
    update({ canPrompt: true })
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    update({ installed: true, canPrompt: false })
  })
}

/** Shows the native install dialog. Resolves true if the user accepted. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const event = deferred
  deferred = null
  update({ canPrompt: false })
  await event.prompt()
  const { outcome } = await event.userChoice
  return outcome === 'accepted'
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
    () => state,
  )
}
