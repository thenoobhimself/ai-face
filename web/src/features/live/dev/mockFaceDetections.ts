/**
 * DEV ONLY (?mock=1): fake faces slowly moving over the video, to check the overlay
 * design and alignment. Loaded through a literal import.meta.env.DEV dynamic import,
 * so it is absent from production builds.
 */
import type { Detection, FaceDetectionSource } from '../lib/faceDetections'

const FPS = 10

export const mockFaceDetectionSource: FaceDetectionSource = {
  start(onDetections) {
    const t0 = performance.now()
    const tick = () => {
      const t = (performance.now() - t0) / 1000
      const faces: Detection[] = []

      // Recognized: slow figure-eight around the left-centre
      const cx = 0.42 + 0.08 * Math.sin(t * 0.5)
      const cy = 0.42 + 0.05 * Math.sin(t * 1.0)
      const w = 0.13 + 0.015 * Math.sin(t * 0.3)
      const h = w * 1.6 // 16:9 frame: a ~square face is taller in normalized units
      faces.push({
        id: 'mock-sami',
        bbox: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2],
        personId: 'mock-sami',
        name: 'Sami',
        relation: 'Ton frère',
        color: 'amber',
        confidence: 0.86 + 0.06 * Math.sin(t),
      })

      // Unknown: drifts on the right, hidden 3 s out of every 10 s (fade in/out)
      if (t % 10 < 7) {
        const ux = 0.74 + 0.04 * Math.cos(t * 0.4)
        const uy = 0.36 + 0.03 * Math.sin(t * 0.7)
        const uw = 0.09
        const uh = uw * 1.6
        faces.push({
          id: 'mock-unknown',
          bbox: [ux - uw / 2, uy - uh / 2, ux + uw / 2, uy + uh / 2],
        })
      }

      onDetections(faces)
    }
    tick()
    const timer = setInterval(tick, 1000 / FPS)
    return () => clearInterval(timer)
  },
}
