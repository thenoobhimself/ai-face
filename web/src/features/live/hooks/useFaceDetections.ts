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
  return null
}

/** True when the DEV face mock is on (lets the overlay render without a stream). */
export const isMockFaces = (): boolean => import.meta.env.DEV && mockFacesRequested()

/**
 * Faces on the current frame: the DEV mock when `?mock=1`, otherwise `live` (the AI
 * service tracks from the live session). Empty when disabled.
 */
export function useFaceDetections({
  enabled,
  live,
}: {
  enabled: boolean
  live: Detection[]
}): Detection[] {
  const [mockDetections, setDetections] = useState<Detection[]>([])
  const mock = isMockFaces()

  useEffect(() => {
    if (!enabled || !mock) return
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
  }, [enabled, mock])

  if (!enabled) return NONE
  return mock ? mockDetections : live
}

const NONE: Detection[] = []
