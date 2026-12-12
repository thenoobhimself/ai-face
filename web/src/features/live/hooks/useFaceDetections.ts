import { useEffect, useState } from 'react'
import type { Detection, FaceDetectionSource } from '../lib/faceDetections'

const MOCK_FLAG = 'faceconnect.dev.mockFaces'

/**
 * DEV ONLY: `?mock=1` turns the fake faces on (`?mock=0` off). Remembered for the tab
 * so it survives navigation. Always false in production builds.
 */
function mockFacesRequested(): boolean {
  if (!import.meta.env.DEV) return false
  const q = new URLSearchParams(window.location.search).get('mock')
  if (q === '1') sessionStorage.setItem(MOCK_FLAG, '1')
  if (q === '0') sessionStorage.removeItem(MOCK_FLAG)
  return sessionStorage.getItem(MOCK_FLAG) === '1'
}

async function loadSource(): Promise<FaceDetectionSource | null> {
  // Literal import.meta.env.DEV: the mock is tree-shaken out of production.
  if (import.meta.env.DEV && mockFacesRequested()) {
    const m = await import('../dev/mockFaceDetections')
    return m.mockFaceDetectionSource
  }
  // TODO: in-browser detection (MediaPipe) + AI server names matched to boxes.
  return null
}

/** True when the DEV face mock is on (lets the overlay render without a stream). */
export const isMockFaces = (): boolean => import.meta.env.DEV && mockFacesRequested()

/** Faces on the current frame. Empty when disabled or when no source is available. */
export function useFaceDetections({ enabled }: { enabled: boolean }): Detection[] {
  const [detections, setDetections] = useState<Detection[]>([])

  useEffect(() => {
    if (!enabled) return
    let stop: (() => void) | undefined
    let cancelled = false
    void loadSource().then((source) => {
      if (!cancelled && source) stop = source.start(setDetections)
    })
    return () => {
      cancelled = true
      stop?.()
      setDetections([])
    }
  }, [enabled])

  return detections
}
