import { useEffect, useRef, useState, type RefObject } from 'react'
import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { signatureStyles } from '@/shared/ui'
import { coverTransform, labelPlacement, toScreenBox, type Detection } from '../lib/faceDetections'

interface FaceOverlayProps {
  detections: readonly Detection[]
  /** the <video> (or dev preview <img>) this layer sits exactly on top of (same box, object-fit: cover) */
  videoRef: RefObject<HTMLVideoElement | HTMLImageElement | null>
  /** px kept free at the top (status pill): labels flip below the box there */
  safeTop?: number
  className?: string
}

interface Size {
  cw: number
  ch: number
  vw: number
  vh: number
}

const LABEL_HEIGHT = 34
const FADE_OUT_MS = 200

const nativeSize = (el: HTMLVideoElement | HTMLImageElement) =>
  el instanceof HTMLVideoElement
    ? { vw: el.videoWidth, vh: el.videoHeight }
    : { vw: el.naturalWidth, vh: el.naturalHeight }

/** Tracks the element size and the native frame size (both change at runtime). */
function useVideoGeometry(videoRef: RefObject<HTMLVideoElement | HTMLImageElement | null>): Size {
  const [size, setSize] = useState<Size>({ cw: 0, ch: 0, vw: 0, vh: 0 })
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const update = () =>
      setSize((prev) => {
        const next = { cw: video.clientWidth, ch: video.clientHeight, ...nativeSize(video) }
        return prev.cw === next.cw &&
          prev.ch === next.ch &&
          prev.vw === next.vw &&
          prev.vh === next.vh
          ? prev
          : next
      })
    update()
    // element resize covers window resize + orientation change; 'resize' on the video
    // fires when the stream's native resolution changes
    const ro = new ResizeObserver(update)
    ro.observe(video)
    video.addEventListener('loadedmetadata', update)
    video.addEventListener('resize', update)
    // MJPEG <img> (dev preview) fires no reliable event when its first frame arrives
    const poll = video instanceof HTMLImageElement ? setInterval(update, 1000) : undefined
    return () => {
      clearInterval(poll)
      ro.disconnect()
      video.removeEventListener('loadedmetadata', update)
      video.removeEventListener('resize', update)
    }
  }, [videoRef])
  return size
}

/** Keeps faces that just disappeared for a moment so they can fade out. */
function usePresence(detections: readonly Detection[]) {
  const [prev, setPrev] = useState(detections)
  const [leaving, setLeaving] = useState<Detection[]>([])

  if (detections !== prev) {
    const ids = new Set(detections.map((d) => d.id))
    const gone = prev.filter((p) => !ids.has(p.id))
    setPrev(detections)
    setLeaving((l) => [
      ...l.filter((x) => !ids.has(x.id) && !gone.some((g) => g.id === x.id)),
      ...gone,
    ])
  }

  useEffect(() => {
    if (leaving.length === 0) return
    const timer = setTimeout(() => setLeaving([]), FADE_OUT_MS)
    return () => clearTimeout(timer)
  }, [leaving])

  return { visible: detections, leaving }
}

/**
 * Face boxes + name labels drawn over the live video with DOM elements (crisp text,
 * cheap transforms). Known person: signature-colour box with glow + glass label.
 * Unknown face: thin dashed white box + "Inconnu". Pending (the AI is still deciding):
 * faint thin box, no label. New names are announced politely
 * to screen readers.
 */
export function FaceOverlay({ detections, videoRef, safeTop = 64, className }: FaceOverlayProps) {
  const t = useT()
  const { cw, ch, vw, vh } = useVideoGeometry(videoRef)
  const transform = coverTransform(vw, vh, cw, ch)
  const { visible, leaving } = usePresence(detections)

  // Screen readers: announce each person once while they stay in view.
  const announced = useRef(new Set<string>())
  const liveRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const present = new Set<string>()
    const fresh: string[] = []
    for (const d of detections) {
      if (!d.name) continue
      const key = d.personId ?? d.id
      present.add(key)
      if (!announced.current.has(key)) fresh.push(t.live.announce(d.name, d.relation))
    }
    announced.current = present
    if (fresh.length > 0 && liveRef.current) liveRef.current.textContent = fresh.join('. ')
  }, [detections, t])

  const items = [
    ...visible.map((d) => ({ d, out: false })),
    ...leaving.map((d) => ({ d, out: true })),
  ]

  return (
    <>
      <div
        aria-hidden
        className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}
      >
        {cw > 0 &&
          items.map(({ d, out }) => {
            const box = toScreenBox(d.bbox, transform)
            const known = d.name !== undefined
            const pending = !known && d.status === 'pending'
            const s = known ? signatureStyles[d.color ?? 'amber'] : undefined
            const place = labelPlacement(box, LABEL_HEIGHT, safeTop)
            return (
              <div
                key={d.id}
                className={cn(
                  'absolute top-0 left-0 transition-[transform,width,height,opacity] ease-out will-change-transform',
                  out ? 'opacity-0 duration-200' : 'opacity-100 duration-150 starting:opacity-0',
                )}
                style={{
                  transform: `translate3d(${box.x}px, ${box.y}px, 0)`,
                  width: box.width,
                  height: box.height,
                }}
              >
                <div
                  className={cn(
                    'size-full rounded-2xl',
                    s
                      ? `border-[2.5px] ${s.border} ${s.halo}`
                      : pending
                        ? 'border border-white/35'
                        : 'border-[1.5px] border-dashed border-white/70',
                  )}
                />
                {!pending && (
                  <div
                    className={cn(
                      'absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white bg-white/80 whitespace-nowrap text-ink shadow-glass backdrop-blur-md',
                      place === 'above' ? 'bottom-full mb-2' : 'top-full mt-2',
                      known
                        ? 'h-[2.125rem] px-3 text-[0.875rem]'
                        : 'h-7 px-2.5 text-[0.75rem] font-semibold',
                    )}
                  >
                    {s && <span className={cn('size-2 rounded-full', s.dot)} />}
                    {known ? (
                      <>
                        <span className="font-bold">{d.name}</span>
                        {d.relation && <span className="text-ink-2">{d.relation}</span>}
                        {d.voiceMatch && (
                          <span
                            className={cn(
                              'ml-0.5 rounded-full px-1.5 py-0.5 text-[0.6875rem] font-semibold',
                              s?.glow,
                              s?.text,
                            )}
                          >
                            <span aria-hidden>🎙 </span>
                            {t.live.voiceMatch}
                          </span>
                        )}
                      </>
                    ) : (
                      t.live.unknownFace
                    )}
                  </div>
                )}
              </div>
            )
          })}
      </div>
      <p ref={liveRef} aria-live="polite" className="sr-only" />
    </>
  )
}
