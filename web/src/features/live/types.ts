/** WHEP player state machine (useWhepPlayer, phase 2). */
export type StreamStatus = 'idle' | 'connecting' | 'waiting' | 'live' | 'reconnecting' | 'error'

/**
 * Recognition event pushed by the AI service over WebSocket (see VISION/VOICE briefs).
 * person_id is opaque: the app resolves the display name from the user's circle.
 * The server never sends names, and never sends events for "Unknown".
 */
export interface AiEvent {
  type: 'face' | 'voice'
  person_id: string
  /** 0..1 */
  confidence: number
  /** Unix time, seconds */
  time: number
  /** face only: [x1, y1, x2, y2] in source-frame pixels */
  bbox?: [number, number, number, number]
}
