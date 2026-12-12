import { useEffect, useState, type RefObject } from 'react'

export type CameraError = 'denied' | 'notFound' | 'insecure' | 'unavailable'

function unsupportedReason(): CameraError | null {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return typeof window !== 'undefined' && !window.isSecureContext ? 'insecure' : 'unavailable'
  }
  return null
}

/**
 * Front camera preview in `videoRef` while `enabled`. Tracks are stopped as soon as it is
 * disabled or unmounted (privacy: the camera light must go off). Nothing is recorded.
 */
export function useCamera(videoRef: RefObject<HTMLVideoElement | null>, enabled: boolean) {
  const [unsupported] = useState(unsupportedReason)
  const [error, setError] = useState<CameraError | null>(null)
  const [readyStream, setReadyStream] = useState<MediaStream | null>(null)

  useEffect(() => {
    if (!enabled || unsupported) return
    const video = videoRef.current
    let cancelled = false
    let stream: MediaStream | null = null

    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
      })
      .then(async (s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream = s
        if (video) {
          video.srcObject = s
          await video.play().catch(() => undefined)
        }
        setError(null)
        setReadyStream(s)
      })
      .catch((e: unknown) => {
        if (cancelled) return
        const name = e instanceof DOMException ? e.name : ''
        setError(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'denied'
            : name === 'NotFoundError' || name === 'OverconstrainedError'
              ? 'notFound'
              : 'unavailable',
        )
      })

    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
      if (video) video.srcObject = null
      setReadyStream(null)
    }
  }, [enabled, unsupported, videoRef])

  return { ready: enabled && readyStream !== null, error: unsupported ?? error }
}

/** Grabs the current frame at full resolution as a JPEG (un-mirrored, as the camera sees it). */
export function captureFrame(video: HTMLVideoElement, quality = 0.92): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const ctx = canvas.getContext('2d')
  if (!ctx || canvas.width === 0) return Promise.resolve(null)
  ctx.drawImage(video, 0, 0)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}
