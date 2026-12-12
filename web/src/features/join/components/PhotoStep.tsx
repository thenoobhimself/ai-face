import { useRef, type ChangeEvent } from 'react'
import { MAX_ENROLL_PHOTOS, MIN_ENROLL_PHOTOS } from '@/services'
import type { PhotoReason } from '@/shared/enroll/aiEnrollClient'
import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { Alert, Button, Spinner } from '@/shared/ui'
import { captureFrame, useCamera } from '../hooks/useCamera'
import { useFrameGuidance } from '../hooks/useFrameGuidance'
import type { CapturedPhoto } from '../types'

interface PhotoStepProps {
  photos: CapturedPhoto[]
  onAdd: (blob: Blob) => void
  onRemove: (id: string) => void
  onSubmit: () => void
  submitting: boolean
  error: string | undefined
  /** AI quality feedback: photos refused by the enrollment service (id -> reasons). */
  rejected?: ReadonlyMap<string, readonly PhotoReason[]>
}

/**
 * Live selfie capture with guidance (light, blur, and face position where the browser
 * supports face detection). Falls back to the native camera picker when live video is
 * unavailable (no https, permission denied...).
 */
export function PhotoStep({
  photos,
  onAdd,
  onRemove,
  onSubmit,
  submitting,
  error,
  rejected,
}: PhotoStepProps) {
  const t = useT()
  const videoRef = useRef<HTMLVideoElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const full = photos.length >= MAX_ENROLL_PHOTOS
  const camera = useCamera(videoRef, !full && !submitting)
  const guidance = useFrameGuidance(videoRef, camera.ready)
  const missing = Math.max(0, MIN_ENROLL_PHOTOS - photos.length)
  const pose = t.join.photos.poses[Math.min(photos.length, t.join.photos.poses.length - 1)]

  const shoot = async () => {
    const video = videoRef.current
    if (!video || full) return
    const blob = await captureFrame(video)
    if (blob) onAdd(blob)
  }

  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_ENROLL_PHOTOS - photos.length)
    files.forEach(onAdd)
    e.target.value = ''
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-muted">{t.join.photos.intro(MIN_ENROLL_PHOTOS, MAX_ENROLL_PHOTOS)}</p>

      {!full && !camera.error && (
        <>
          <div className="relative mx-auto aspect-[3/4] w-full max-w-sm overflow-hidden rounded-3xl bg-black">
            {/* mirrored preview feels natural for a selfie; the capture is not mirrored */}
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              aria-hidden
              className="size-full -scale-x-100 object-cover"
            />
            <svg
              viewBox="0 0 300 400"
              aria-hidden
              className="pointer-events-none absolute inset-0 size-full"
            >
              <defs>
                <mask id="oval-mask">
                  <rect width="300" height="400" fill="white" />
                  <ellipse cx="150" cy="190" rx="105" ry="140" fill="black" />
                </mask>
              </defs>
              <rect width="300" height="400" fill="rgba(0,0,0,.45)" mask="url(#oval-mask)" />
              <ellipse
                cx="150"
                cy="190"
                rx="105"
                ry="140"
                fill="none"
                strokeWidth="4"
                className={guidance === 'ok' ? 'stroke-success' : 'stroke-accent'}
              />
            </svg>
            {!camera.ready && (
              <div className="absolute inset-0 grid place-items-center text-accent">
                <Spinner size="lg" label={t.join.photos.guidance.starting} />
              </div>
            )}
          </div>
          <p className="text-center text-lg font-bold">{pose}</p>
          <p
            aria-live="polite"
            className={cn(
              'min-h-7 text-center font-semibold',
              guidance === 'ok' ? 'text-success' : 'text-warning',
            )}
          >
            {camera.ready ? t.join.photos.guidance[guidance] : ''}
          </p>
          <Button
            size="lg"
            fullWidth
            disabled={!camera.ready}
            aria-label={t.join.photos.shootLabel(photos.length + 1)}
            onClick={() => void shoot()}
          >
            {t.join.photos.shoot}
          </Button>
        </>
      )}

      {!full && camera.error && (
        <>
          <Alert tone="info">{t.join.photos.cameraError[camera.error]}</Alert>
          <p className="text-center text-lg font-bold">{pose}</p>
        </>
      )}

      {/* Native picker: fallback when live video fails, works without https */}
      {!full && (
        <>
          <input
            ref={fileRef}
            id="photo-file"
            type="file"
            accept="image/*"
            capture="user"
            multiple
            onChange={onFiles}
            className="sr-only"
          />
          <Button
            variant={camera.error ? 'primary' : 'ghost'}
            size={camera.error ? 'lg' : 'md'}
            fullWidth
            onClick={() => fileRef.current?.click()}
          >
            {t.join.photos.fallback}
          </Button>
        </>
      )}

      <p className="font-semibold">{t.join.photos.count(photos.length, MAX_ENROLL_PHOTOS)}</p>
      {photos.length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {photos.map((p, i) => {
            const reasons = rejected?.get(p.id)
            return (
              <li key={p.id} className="relative flex flex-col gap-1">
                <img
                  src={p.url}
                  alt={t.join.photos.thumbAlt(i + 1)}
                  className={cn(
                    'aspect-square w-full rounded-2xl object-cover',
                    reasons && 'ring-4 ring-danger',
                  )}
                />
                {reasons && (
                  <p className="text-xs leading-tight font-semibold text-danger">
                    {t.join.photos.rejectedPhoto(
                      i + 1,
                      reasons.map((r) => t.enroll.photoReasons[r]).join(', ') ||
                        t.enroll.photoReasons.other,
                    )}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => onRemove(p.id)}
                  aria-label={t.join.photos.remove(i + 1)}
                  className="absolute top-1 right-1 grid size-11 place-items-center rounded-full bg-black/75 text-xl font-bold text-white"
                >
                  <span aria-hidden>×</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <p className="text-sm text-ink-muted">{t.join.photos.privacy}</p>
      {error && <Alert>{error}</Alert>}
      {missing > 0 ? (
        <p className="text-center text-ink-muted">{t.join.photos.minNeeded(missing)}</p>
      ) : (
        <Button size="lg" fullWidth loading={submitting} onClick={onSubmit}>
          {submitting ? t.join.photos.sending : t.join.photos.submit}
        </Button>
      )}
    </div>
  )
}
