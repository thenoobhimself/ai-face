import { createSpeechService, type SpeechService } from './speechService'

export { createAnnouncer, type Announcer } from './announcer'
export { createSpeechService, type SpeechService } from './speechService'

let instance: SpeechService | null = null

/** App-wide speech service (one speechSynthesis queue per page). */
export function getSpeech(): SpeechService {
  instance ??= createSpeechService()
  return instance
}
