import { useEffect, useState, type RefObject } from 'react'
import { guidanceFor, measureFrame, type FaceBox, type Guidance } from '../lib/frameQuality'

const SAMPLE_WIDTH = 160
const INTERVAL_MS = 400

interface DetectedFace {
  boundingBox: DOMRectReadOnly
}
interface FaceDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedFace[]>
}
type FaceDetectorCtor = new (opts?: {
  fastMode?: boolean
  maxDetectedFaces?: number
}) => FaceDetectorLike

/** Shape Detection API: Chrome on Android/ChromeOS only. Progressive enhancement. */
function createFaceDetector(): FaceDetectorLike | null {
  const Ctor = (window as Window & { FaceDetector?: FaceDetectorCtor }).FaceDetector
  if (!Ctor) return null
  try {
    return new Ctor({ fastMode: true, maxDetectedFaces: 3 })
  } catch {
    return null
  }
}

/** Analyses the preview a few times per second and returns the current instruction. */
export function useFrameGuidance(
  videoRef: RefObject<HTMLVideoElement | null>,
  active: boolean,
): Guidance {
  const [guidance, setGuidance] = useState<Guidance>('analyzing')

  useEffect(() => {
    if (!active) return
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    let detector = createFaceDetector()
    let busy = false

    const tick = async () => {
      const video = videoRef.current
      if (busy || !video || video.videoWidth === 0) return
      busy = true
      try {
        const scale = SAMPLE_WIDTH / video.videoWidth
        canvas.width = SAMPLE_WIDTH
        canvas.height = Math.round(video.videoHeight * scale)
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const metrics = measureFrame(data, canvas.width, canvas.height)

        let faces: FaceBox[] | null = null
        if (detector) {
          try {
            const found = await detector.detect(video)
            faces = found.map(({ boundingBox: b }) => ({
              x: b.x / video.videoWidth,
              y: b.y / video.videoHeight,
              width: b.width / video.videoWidth,
              height: b.height / video.videoHeight,
            }))
          } catch {
            detector = null // not usable on this device: light/blur checks only
          }
        }
        setGuidance(guidanceFor(metrics, faces))
      } finally {
        busy = false
      }
    }

    const id = setInterval(() => void tick(), INTERVAL_MS)
    return () => clearInterval(id)
  }, [active, videoRef])

  return active ? guidance : 'analyzing'
}
