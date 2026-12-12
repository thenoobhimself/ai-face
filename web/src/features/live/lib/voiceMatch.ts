/** Face and voice of the same person within this window = "visage + voix". */
export const VOICE_MATCH_WINDOW_MS = 5000

export interface Corroborator {
  /** The face of `personId` is in view. Returns true if their voice was heard within the window. */
  seenFace(personId: string, now: number): boolean
  /** The voice of `personId` was recognized. Returns true if their face was seen within the window. */
  heardVoice(personId: string, now: number): boolean
  reset(): void
}

/** Remembers the last face sighting and the last voice event per person (memory only). */
export function createCorroborator(windowMs = VOICE_MATCH_WINDOW_MS): Corroborator {
  const faceAt = new Map<string, number>()
  const voiceAt = new Map<string, number>()
  const within = (map: Map<string, number>, id: string, now: number) => {
    const at = map.get(id)
    return at !== undefined && Math.abs(now - at) <= windowMs
  }
  return {
    seenFace(personId, now) {
      faceAt.set(personId, now)
      return within(voiceAt, personId, now)
    },
    heardVoice(personId, now) {
      voiceAt.set(personId, now)
      return within(faceAt, personId, now)
    },
    reset() {
      faceAt.clear()
      voiceAt.clear()
    },
  }
}
