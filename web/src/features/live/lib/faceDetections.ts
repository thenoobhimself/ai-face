import type { SignatureColor } from '@/services'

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
}

/**
 * Where detections come from. Planned implementations:
 *  1. in-browser face detection (MediaPipe) on the <video> element: boxes perfectly in
 *     sync with the picture, ids from a simple IoU tracker;
 *  2. names from the AI server WebSocket (person_id + bbox) matched to those boxes by IoU,
 *     then resolved against the user's circle (name, colour, relation).
 * Today only the DEV mock exists (dev/mockFaceDetections.ts).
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
