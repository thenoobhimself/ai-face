import { describe, expect, it } from 'vitest'
import { createCorroborator } from './voiceMatch'

describe('createCorroborator', () => {
  it('matches a voice heard within 5 s of the face, in either order', () => {
    const c = createCorroborator(5000)
    expect(c.seenFace('p1', 0)).toBe(false)
    expect(c.heardVoice('p1', 4000)).toBe(true)

    expect(c.heardVoice('p2', 10_000)).toBe(false)
    expect(c.seenFace('p2', 14_000)).toBe(true)
  })

  it('does not match too late or another person', () => {
    const c = createCorroborator(5000)
    c.seenFace('p1', 0)
    expect(c.heardVoice('p1', 5001)).toBe(false)
    expect(c.heardVoice('p2', 5001)).toBe(false)
    c.reset()
    expect(c.seenFace('p1', 5002)).toBe(false)
  })
})
