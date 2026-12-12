import { useEffect, useRef, type RefObject } from 'react'

interface WhepVideoProps {
  stream: MediaStream | null
  label: string
  className?: string
  /** optional external ref (e.g. for the face overlay geometry) */
  videoRef?: RefObject<HTMLVideoElement | null>
}

/** Muted inline video bound to a MediaStream (autoplay works on iOS when muted + inline). */
export function WhepVideo({ stream, label, className, videoRef }: WhepVideoProps) {
  const internalRef = useRef<HTMLVideoElement>(null)
  const ref = videoRef ?? internalRef

  useEffect(() => {
    const video = ref.current
    if (!video) return
    if (video.srcObject !== stream) video.srcObject = stream
    if (stream) video.play().catch(() => undefined)
  }, [stream, ref])

  return (
    <video
      ref={ref}
      aria-label={label}
      autoPlay
      playsInline
      muted
      disablePictureInPicture
      className={className}
    />
  )
}
