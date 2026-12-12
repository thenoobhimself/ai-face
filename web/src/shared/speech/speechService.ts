/**
 * Thin wrapper around the Web Speech API (speechSynthesis), French voice.
 * Safe to call anywhere: it is a no-op where speech is unsupported (tests, old browsers).
 */
export interface SpeechService {
  readonly supported: boolean
  /** Returns false when the utterance was dropped (unsupported, or queue full). */
  speak(text: string): boolean
  cancel(): void
  /**
   * Browsers (autoplay policy, iOS) only play speech once it was started from a user
   * gesture. Call this from a tap handler before the first automatic announcement.
   * `text` is spoken audibly to warm the voice up ("Son activé"); default: silent.
   */
  unlock(text?: string): void
  /** True once unlocked by a gesture in this page (false again if the browser refused). */
  isUnlocked: () => boolean
  /** Called whenever `isUnlocked()` changes. Returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void
}

interface SpeechOptions {
  synth?: SpeechSynthesis | undefined
  lang?: string
  rate?: number
  /** Max utterances waiting or playing; extra ones are dropped (stale names are useless). */
  maxQueue?: number
}

function pickVoice(synth: SpeechSynthesis, lang: string): SpeechSynthesisVoice | null {
  const voices = synth.getVoices()
  const prefix = lang.slice(0, 2)
  return (
    voices.find((v) => v.lang === lang && v.localService) ??
    voices.find((v) => v.lang === lang) ??
    voices.find((v) => v.lang.startsWith(prefix)) ??
    null
  )
}

export function createSpeechService(options: SpeechOptions = {}): SpeechService {
  const synth =
    'synth' in options
      ? options.synth
      : typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis
        : undefined
  const { lang = 'fr-FR', rate = 1.05, maxQueue = 2 } = options

  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    return {
      supported: false,
      speak: () => false,
      cancel: () => {},
      unlock: () => {},
      isUnlocked: () => false,
      subscribe: () => () => {},
    }
  }

  let voice = pickVoice(synth, lang)
  // Voices load asynchronously on Chrome/Android.
  synth.addEventListener?.('voiceschanged', () => {
    voice = pickVoice(synth, lang)
  })

  let outstanding = 0
  let unlocked = false
  const listeners = new Set<() => void>()
  const setUnlocked = (value: boolean) => {
    if (unlocked === value) return
    unlocked = value
    listeners.forEach((l) => l())
  }
  /** Chrome reports a blocked utterance (no user gesture yet) as "not-allowed". */
  const onBlocked = (e: SpeechSynthesisErrorEvent) => {
    if (e.error === 'not-allowed') setUnlocked(false)
  }

  const utter = (text: string, volume = 1) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    u.rate = rate
    u.volume = volume
    if (voice) u.voice = voice
    return u
  }

  return {
    supported: true,
    speak(text) {
      // Chrome sometimes never fires onend: if nothing is playing or queued, the counter
      // is stale and would block every later announcement.
      if (synth.speaking === false && synth.pending === false) outstanding = 0
      if (outstanding >= maxQueue) return false
      const u = utter(text)
      outstanding++
      const done = () => {
        outstanding = Math.max(0, outstanding - 1)
      }
      u.onend = done
      u.onerror = (e) => {
        done()
        onBlocked(e)
      }
      synth.speak(u)
      return true
    },
    cancel() {
      synth.cancel()
      outstanding = 0
    },
    unlock(text) {
      if (unlocked) return
      setUnlocked(true)
      const u = text ? utter(text) : utter(' ', 0)
      u.onerror = onBlocked
      synth.speak(u)
    },
    isUnlocked: () => unlocked,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
