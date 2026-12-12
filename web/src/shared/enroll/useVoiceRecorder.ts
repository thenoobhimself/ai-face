import { useCallback, useEffect, useRef, useState } from 'react'

export type RecorderError = 'denied' | 'insecure' | 'unsupported'
export type RecorderState =
  | { status: 'idle' }
  | { status: 'recording'; elapsed: number }
  | { status: 'done'; audio: Blob }
  | { status: 'error'; error: RecorderError }

const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return undefined
  return MIME_TYPES.find((m) => MediaRecorder.isTypeSupported(m))
}

function unsupportedReason(): RecorderError | null {
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'insecure'
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    return 'unsupported'
  }
  return null
}

/**
 * Records `seconds` of microphone audio with MediaRecorder, in memory only.
 * The microphone is released as soon as the recording stops, is cancelled or unmounts.
 * Noise suppression is off: it distorts the voice the speaker model must learn.
 */
export function useVoiceRecorder(seconds: number) {
  const [state, setState] = useState<RecorderState>({ status: 'idle' })
  const stopRef = useRef<(() => void) | null>(null)
  const cancelledRef = useRef(false)

  const release = useCallback(() => {
    stopRef.current?.()
    stopRef.current = null
  }, [])

  useEffect(() => release, [release])

  const start = useCallback(async () => {
    const unsupported = unsupportedReason()
    if (unsupported) {
      setState({ status: 'error', error: unsupported })
      return
    }
    cancelledRef.current = false
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: false },
      })
    } catch {
      setState({ status: 'error', error: 'denied' })
      return
    }
    const mimeType = pickMimeType()
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    const chunks: Blob[] = []
    const startedAt = Date.now()
    const tick = setInterval(() => {
      const elapsed = Math.min(seconds, Math.floor((Date.now() - startedAt) / 1000))
      setState({ status: 'recording', elapsed })
    }, 250)
    const timer = setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop()
    }, seconds * 1000)
    const cleanup = () => {
      clearInterval(tick)
      clearTimeout(timer)
      stream.getTracks().forEach((t) => t.stop())
    }
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data)
    }
    recorder.onstop = () => {
      cleanup()
      if (cancelledRef.current) return
      setState({
        status: 'done',
        audio: new Blob(chunks, { type: recorder.mimeType || mimeType || '' }),
      })
    }
    stopRef.current = () => {
      cancelledRef.current = true
      if (recorder.state !== 'inactive') recorder.stop()
      cleanup()
    }
    recorder.start(1000)
    setState({ status: 'recording', elapsed: 0 })
  }, [seconds])

  const reset = useCallback(() => {
    release()
    setState({ status: 'idle' })
  }, [release])

  return { state, start, reset }
}
