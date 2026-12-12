import type { CircleMember, Relationship, SignatureColor } from '@/services'
import type { AiTrack } from '../types'

/**
 * One face on the current video frame.
 * `bbox` is normalized (0..1) relative to the video's NATIVE frame (videoWidth/Height),
 * so it does not depend on how the video is displayed.
 */
export interface Detection {
  /** stable across frames for the same face (tracker id): React key + smooth motion */
  id: string
  bbox: [x1: number, y1: number, x2: number, y2: number]
  /** set only when the face is a recognized member of the user's circle */
  personId?: string
  name?: string
  relation?: string
  color?: SignatureColor
  confidence?: number
  /** pending = the AI is still deciding (subtle box, no label). Default: known if named. */
  status?: 'pending' | 'known' | 'unknown'
  /** face and voice of this person agreed within a few seconds ("visage + voix" badge) */
  voiceMatch?: boolean
}

/**
 * AI service tracks -> overlay detections. A "known" track whose person_id is not in the
 * user's circle (revoked member, stale server) is shown as unknown: never guess a name.
 */
export function tracksToDetections(
  tracks: readonly AiTrack[],
  members: readonly CircleMember[],
  relationLabel: (relationship: Relationship) => string,
): Detection[] {
  return tracks.map((track) => {
    const base = { id: `t${track.track_id}`, bbox: track.bbox }
    if (track.status === 'pending') return { ...base, status: 'pending' }
    const member =
      track.status === 'known' ? members.find((m) => m.id === track.person_id) : undefined
    if (!member) return { ...base, status: 'unknown' }
    return {
      ...base,
      status: 'known',
      personId: member.id,
      name: member.displayName,
      relation: relationLabel(member.relationship),
      color: member.color,
    }
  })
}

/**
 * A pluggable source of detections. The live source is the AI service "tracks" message
 * (LiveSessionProvider -> tracksToDetections); the DEV mock (?mock=1) implements this
 * interface. Possible later: in-browser boxes (MediaPipe) for tighter sync with the picture.
 */
export interface FaceDetectionSource {
  /** Starts emitting; returns a function that stops and releases everything. */
  start(onDetections: (detections: Detection[]) => void): () => void
}

/** How the native video frame is drawn inside its element with object-fit: cover. */
export interface CoverTransform {
  scale: number
  offsetX: number
  offsetY: number
  /** displayed frame size (may exceed the element: the overflow is cropped) */
  width: number
  height: number
}

export function coverTransform(
  videoWidth: number,
  videoHeight: number,
  boxWidth: number,
  boxHeight: number,
): CoverTransform {
  if (videoWidth <= 0 || videoHeight <= 0) {
    return { scale: 1, offsetX: 0, offsetY: 0, width: boxWidth, height: boxHeight }
  }
  const scale = Math.max(boxWidth / videoWidth, boxHeight / videoHeight)
  const width = videoWidth * scale
  const height = videoHeight * scale
  return {
    scale,
    offsetX: (boxWidth - width) / 2,
    offsetY: (boxHeight - height) / 2,
    width,
    height,
  }
}

export interface ScreenBox {
  x: number
  y: number
  width: number
  height: number
}

/** Normalized bbox -> element pixels (may fall partly outside when cropped). */
export function toScreenBox(bbox: Detection['bbox'], t: CoverTransform): ScreenBox {
  const [x1, y1, x2, y2] = bbox
  const left = Math.min(x1, x2)
  const top = Math.min(y1, y2)
  return {
    x: t.offsetX + left * t.width,
    y: t.offsetY + top * t.height,
    width: Math.abs(x2 - x1) * t.width,
    height: Math.abs(y2 - y1) * t.height,
  }
}

/** Label above the box, or below it when there is no room at the top. */
export function labelPlacement(
  box: ScreenBox,
  labelHeight: number,
  safeTop: number,
): 'above' | 'below' {
  return box.y - labelHeight - 8 < safeTop ? 'below' : 'above'
}
