import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as SpeechModule from '@/shared/speech'
import { renderApp, signInDemo } from '@/test/renderApp'

/** A speech service that starts locked, like a fresh page under the autoplay policy. */
const speech = vi.hoisted(() => {
  let unlocked = false
  const listeners = new Set<() => void>()
  return {
    supported: true,
    speak: () => true,
    cancel: () => {},
    unlock: (text?: string) => {
      speech.unlockedWith.push(text)
      if (unlocked) return
      unlocked = true
      listeners.forEach((l) => l())
    },
    isUnlocked: () => unlocked,
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    unlockedWith: [] as (string | undefined)[],
    lock: () => {
      unlocked = false
    },
  }
})
vi.mock('@/shared/speech', async (importOriginal) => ({
  ...(await importOriginal<typeof SpeechModule>()),
  getSpeech: () => speech,
}))

describe('Live: "Activer le son"', { timeout: 20_000 }, () => {
  beforeEach(() => {
    speech.lock()
    speech.unlockedWith.length = 0
  })

  it('unlocks speech audibly, starts the live, saves the choice and disappears', async () => {
    const user = userEvent.setup()
    const { services } = renderApp('/login')
    await signInDemo(user)
    await services.settings.updateSettings({ audioEnabled: true })
    await user.click(screen.getByRole('link', { name: 'En direct' }))

    const button = await screen.findByRole('button', { name: 'Activer le son' })
    await user.click(button)

    expect(speech.unlockedWith[0]).toBe('Son activé')
    expect(screen.queryByRole('button', { name: 'Activer le son' })).not.toBeInTheDocument()
    // live started: the "Démarrer" panel is gone
    expect(screen.queryByRole('button', { name: 'Démarrer' })).not.toBeInTheDocument()
    expect((await services.settings.getSettings()).audioEnabled).toBe(true)

    // still hidden after switching tabs (same page session)
    await user.click(screen.getByRole('link', { name: 'Accueil' }))
    await user.click(await screen.findByRole('link', { name: 'En direct' }))
    await screen.findByRole('heading', { level: 1, name: 'En direct' })
    expect(screen.queryByRole('button', { name: 'Activer le son' })).not.toBeInTheDocument()
  })
})
