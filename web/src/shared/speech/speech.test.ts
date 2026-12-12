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
    const a = createAnnouncer({ supported: true, speak, cancel: vi.fn(), unlock: vi.fn() }, () => 0)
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
})
