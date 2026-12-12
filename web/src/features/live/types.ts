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
  /** face only: [x1, y1, x2, y2] normalized 0..1 relative to the processed frame */
  bbox?: [number, number, number, number]
}

/** One face currently in view (AI service tracker). */
export interface AiTrack {
  track_id: number
  /** pending = still voting; known = circle member (person_id set); unknown = not in the circle */
  status: 'pending' | 'known' | 'unknown'
  person_id: string | null
  /** [x1, y1, x2, y2] normalized 0..1 */
  bbox: [number, number, number, number]
}

/** Sent for every processed frame: all faces in view, to draw a box for each. */
export interface AiTracksMessage {
  type: 'tracks'
  /** Unix time, seconds */
  time: number
  tracks: AiTrack[]
}

export type AiMessage = AiEvent | AiTracksMessage
