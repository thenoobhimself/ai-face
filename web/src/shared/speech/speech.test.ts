import { describe, expect, it, vi } from 'vitest'
import { createAnnouncer } from './announcer'
import { createSpeechService, type SpeechService } from './speechService'

describe('createAnnouncer', () => {
  it('announces each person at most once per cooldown', () => {
    let now = 0
    const speech: SpeechService = {
      supported: true,
      speak: vi.fn(() => true),
      cancel: vi.fn(),
      unlock: vi.fn(),
      isUnlocked: () => true,
      subscribe: () => () => {},
    }
    const a = createAnnouncer(speech, () => now)

    expect(a.announce('p1', 'Sami', 60_000)).toBe(true)
    expect(a.announce('p2', 'Lina', 60_000)).toBe(true) // per-person cooldown
    now = 59_999
    expect(a.announce('p1', 'Sami', 60_000)).toBe(false)
    now = 60_000
    expect(a.announce('p1', 'Sami', 60_000)).toBe(true)
    expect(speech.speak).toHaveBeenCalledTimes(3)
  })

  it('does not start the cooldown when the utterance was dropped', () => {
    const speak = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
    const a = createAnnouncer(
      {
        supported: true,
        speak,
        cancel: vi.fn(),
        unlock: vi.fn(),
        isUnlocked: () => true,
        subscribe: () => () => {},
      },
      () => 0,
    )
    expect(a.announce('p1', 'Sami', 60_000)).toBe(false)
    expect(a.announce('p1', 'Sami', 60_000)).toBe(true)
  })
})

describe('createSpeechService', () => {
  it('is a safe no-op where speech synthesis is unsupported', () => {
    const s = createSpeechService({ synth: undefined })
    expect(s.supported).toBe(false)
    expect(s.speak('Sami')).toBe(false)
  })

  it('unlock() speaks the warm-up text once and reports the unlocked state', () => {
    class FakeUtterance {
      text: string
      volume = 1
      lang = ''
      rate = 1
      voice: unknown = null
      onend: (() => void) | null = null
      onerror: ((e: { error: string }) => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    const spoken: FakeUtterance[] = []
    const synth = {
      speaking: false,
      pending: false,
      getVoices: () => [],
      speak: (u: FakeUtterance) => spoken.push(u),
      cancel: vi.fn(),
    } as unknown as SpeechSynthesis
    const s = createSpeechService({ synth })
    const changed = vi.fn()
    s.subscribe(changed)

    expect(s.isUnlocked()).toBe(false)
    s.unlock('Son activé')
    s.unlock('Son activé')
    expect(s.isUnlocked()).toBe(true)
    expect(spoken.map((u) => [u.text, u.volume])).toEqual([['Son activé', 1]])
    expect(changed).toHaveBeenCalledTimes(1)

    // the browser refused it (no user gesture): locked again, the button comes back
    spoken[0]!.onerror?.({ error: 'not-allowed' })
    expect(s.isUnlocked()).toBe(false)
    vi.unstubAllGlobals()
  })
})
