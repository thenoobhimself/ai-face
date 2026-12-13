import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as SpeechModule from '@/shared/speech'
import { renderApp, signInDemo } from '@/test/renderApp'

const { speak } = vi.hoisted(() => ({ speak: vi.fn((_text: string) => true) }))
vi.mock('@/shared/speech', async (importOriginal) => {
  const original = await importOriginal<typeof SpeechModule>()
  const speech = {
    supported: true,
    speak,
    cancel: () => {},
    unlock: () => {},
    isUnlocked: () => true,
    subscribe: () => () => {},
  }
  return { ...original, getSpeech: () => speech }
})

/** Minimal WebSocket: the test pushes AI messages through `receive`. */
class FakeSocket {
  static last: FakeSocket | null = null
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor() {
    FakeSocket.last = this
  }
  close() {}
  receive(message: object) {
    act(() => this.onmessage?.({ data: JSON.stringify(message) }))
  }
}

const now = () => Date.now() / 1000

describe('Live session: voice', { timeout: 20_000 }, () => {
  beforeEach(() => {
    speak.mockClear()
    FakeSocket.last = null
    vi.stubGlobal('WebSocket', FakeSocket)
  })
  afterEach(() => vi.unstubAllGlobals())

  const voice = (personId: string) => ({
    type: 'voice',
    person_id: personId,
    confidence: 0.9,
    time: now(),
  })

  async function startLive() {
    const user = userEvent.setup()
    renderApp('/login')
    await signInDemo(user)
    await user.click(screen.getByRole('button', { name: 'Démarrer' }))
    await screen.findByRole('heading', { level: 1, name: 'En direct' })
    await vi.waitFor(() => expect(FakeSocket.last).not.toBeNull())
    return { user, socket: FakeSocket.last! }
  }

  it('shows "Sami parle" with the relationship in a polite live region, even with no face in view', async () => {
    const { socket } = await startLive()
    socket.receive(voice('p_demo_sami'))

    const toast = await screen.findByText('Sami parle')
    const region = toast.closest('[aria-live="polite"]')!
    expect(region).toHaveAttribute('role', 'status')
    expect(region).toHaveTextContent('Sami parle, Famille')
    expect(speak).toHaveBeenCalledExactlyOnceWith('Sami, famille')
  })

  it('shares the announce cooldown between voice and face (one announcement per person)', async () => {
    const { socket } = await startLive()
    socket.receive(voice('p_demo_sami'))
    socket.receive({ ...voice('p_demo_sami'), type: 'face', bbox: [0.4, 0.3, 0.5, 0.5] })
    socket.receive(voice('p_demo_sami'))
    expect(speak).toHaveBeenCalledTimes(1)

    socket.receive({ ...voice('p_demo_lina'), type: 'face', bbox: [0.4, 0.3, 0.5, 0.5] })
    socket.receive(voice('p_demo_lina'))
    expect(speak).toHaveBeenCalledTimes(2)
    expect(speak).toHaveBeenLastCalledWith('Lina, ami')
  })

  it('stacks at most 2 speakers (newest first) and ignores people outside the circle', async () => {
    const { socket } = await startLive()
    socket.receive(voice('p_demo_sami'))
    socket.receive(voice('p_demo_lina'))
    socket.receive(voice('p_stranger'))
    const region = (await screen.findByText('Lina parle')).closest('[role="status"]')!
    expect(region.textContent).toMatch(/Lina parle.*Sami parle/)

    socket.receive(voice('p_demo_karim'))
    expect(await screen.findByText('Karim parle')).toBeInTheDocument()
    expect(screen.queryByText('Sami parle')).not.toBeInTheDocument()
    expect(region.querySelectorAll('p')).toHaveLength(2)
  })

  it('lists voice recognitions in "Vus récemment" on Home', async () => {
    const { user, socket } = await startLive()
    socket.receive(voice('p_demo_sami'))
    await user.click(screen.getByRole('link', { name: 'Accueil' }))
    const list = await screen.findByRole('region', { name: 'Vus récemment' })
    expect(list).toHaveTextContent('Sami')
    expect(list).toHaveTextContent('reconnu par la voix')
  })
})
