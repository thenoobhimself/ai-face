import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VoicePrototypeCard } from './VoicePrototypeCard'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const tick = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}
const live = () => document.querySelector('[aria-live="polite"]')

describe('VoicePrototypeCard (UI only)', () => {
  it('idle -> listening (8 s countdown) -> done -> idle', () => {
    render(<VoicePrototypeCard />)
    expect(screen.getByText('Sans caméra, avec le micro du téléphone')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reconnaissance vocale' }))

    expect(screen.getByText('J’écoute… 8 s')).toBeInTheDocument()
    expect(screen.getByText('Laisse la personne parler')).toBeInTheDocument()
    expect(live()).toHaveTextContent('Écoute en cours')
    expect(screen.getByRole('button', { name: 'Arrêter' })).toHaveFocus()
    tick(1000)
    expect(screen.getByText('J’écoute… 7 s')).toBeInTheDocument()
    tick(6000)
    expect(screen.getByText('J’écoute… 1 s')).toBeInTheDocument()
    tick(1000)

    expect(screen.getAllByText('Bientôt disponible').length).toBeGreaterThan(0)
    expect(live()).toHaveTextContent('Bientôt disponible')
    fireEvent.click(screen.getByRole('button', { name: 'Compris' }))
    expect(screen.getByRole('button', { name: 'Reconnaissance vocale' })).toHaveFocus()
    expect(live()).toHaveTextContent('')
  })

  it('"Arrêter" cancels and returns to idle (no "done" later)', () => {
    render(<VoicePrototypeCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Reconnaissance vocale' }))
    tick(3000)
    fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }))
    expect(screen.getByRole('button', { name: 'Reconnaissance vocale' })).toBeInTheDocument()
    tick(10_000)
    expect(screen.queryByText('Bientôt disponible')).not.toBeInTheDocument()
  })

  it('clears the timer when leaving Home (unmount)', () => {
    const clear = vi.spyOn(globalThis, 'clearInterval')
    const { unmount } = render(<VoicePrototypeCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Reconnaissance vocale' }))
    clear.mockClear()
    unmount()
    expect(clear).toHaveBeenCalled()
  })
})
