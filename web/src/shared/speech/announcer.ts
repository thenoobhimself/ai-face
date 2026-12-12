import type { SpeechService } from './speechService'

/**
 * Announces a text at most once per key within the cooldown window
 * (key = person_id, so each person has their own cooldown).
 */
export interface Announcer {
  /** Returns true if the text was spoken. */
  announce(key: string, text: string, cooldownMs: number): boolean
  reset(): void
}

export function createAnnouncer(speech: SpeechService, now: () => number = Date.now): Announcer {
  const lastSpoken = new Map<string, number>()
  return {
    announce(key, text, cooldownMs) {
      const t = now()
      const last = lastSpoken.get(key)
      if (last !== undefined && t - last < cooldownMs) return false
      if (!speech.speak(text)) return false
      lastSpoken.set(key, t)
      return true
    },
    reset() {
      lastSpoken.clear()
    },
  }
}
