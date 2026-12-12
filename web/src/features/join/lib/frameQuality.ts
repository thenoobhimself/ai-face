/**
 * Live capture guidance, computed on small downscaled frames (cheap enough for phones).
 * Thresholds are PROVISIONAL: the enrollment service does the authoritative quality
 * checks (VISION_TEAM_BRIEF §6: size, blur, pose) and may still reject a photo.
 */
export type Guidance =
  | 'analyzing'
  | 'no_face'
  | 'many_faces'
  | 'too_far'
  | 'off_center'
  | 'too_dark'
  | 'too_bright'
  | 'blurry'
  | 'ok'

export const QUALITY = {
  minBrightness: 45,
  maxBrightness: 215,
  /** variance of the Laplacian on a 160px-wide grayscale frame */
  minSharpness: 40,
  /** face width / frame width */
  minFaceWidth: 0.25,
  /** max distance of the face centre from the frame centre (fraction of frame) */
  maxCenterOffset: 0.15,
} as const

/** Normalized face box (0..1 of frame width/height). */
export interface FaceBox {
  x: number
  y: number
  width: number
  height: number
}

export interface FrameMetrics {
  /** mean luminance 0..255 */
  brightness: number
  /** variance of the 4-neighbour Laplacian (higher = sharper) */
  sharpness: number
}

/** RGBA pixels -> brightness + sharpness. */
export function measureFrame(rgba: Uint8ClampedArray, width: number, height: number): FrameMetrics {
  const n = width * height
  const gray = new Float32Array(n)
  let sum = 0
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const g = 0.299 * rgba[p]! + 0.587 * rgba[p + 1]! + 0.114 * rgba[p + 2]!
    gray[i] = g
    sum += g
  }

  let lapSum = 0
  let lapSq = 0
  let count = 0
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      const lap = gray[i - 1]! + gray[i + 1]! + gray[i - width]! + gray[i + width]! - 4 * gray[i]!
      lapSum += lap
      lapSq += lap * lap
      count++
    }
  }
  const mean = count > 0 ? lapSum / count : 0
  return {
    brightness: n > 0 ? sum / n : 0,
    sharpness: count > 0 ? lapSq / count - mean * mean : 0,
  }
}

/**
 * Picks the single most useful instruction. `faces` is null when face detection is not
 * available in this browser (then only light and blur are checked).
 */
export function guidanceFor(metrics: FrameMetrics, faces: FaceBox[] | null): Guidance {
  if (metrics.brightness < QUALITY.minBrightness) return 'too_dark'
  if (metrics.brightness > QUALITY.maxBrightness) return 'too_bright'
  if (faces) {
    if (faces.length === 0) return 'no_face'
    if (faces.length > 1) return 'many_faces'
    const f = faces[0]!
    if (f.width < QUALITY.minFaceWidth) return 'too_far'
    const cx = f.x + f.width / 2
    const cy = f.y + f.height / 2
    if (
      Math.abs(cx - 0.5) > QUALITY.maxCenterOffset ||
      Math.abs(cy - 0.5) > QUALITY.maxCenterOffset + 0.05
    ) {
      return 'off_center'
    }
  }
  if (metrics.sharpness < QUALITY.minSharpness) return 'blurry'
  return 'ok'
}
