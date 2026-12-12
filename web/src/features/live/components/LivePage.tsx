import { lazy, Suspense, useRef } from 'react'
import { env } from '@/shared/config/env'
import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { getSpeech } from '@/shared/speech'
import { AmbientBackground, Button, Page } from '@/shared/ui'
import { SpeakerIcon } from '@/shared/ui/icons'
import { isMockFaces, useFaceDetections } from '../hooks/useFaceDetections'
import { FaceOverlay } from './FaceOverlay'
import { LiveStatePanel } from './LiveStatePanel'
import { useLiveSession } from './liveSessionContext'
import { StreamStatusBadge } from './StreamStatusBadge'
import { VoiceToasts } from './VoiceToasts'
import { WhepVideo } from './WhepVideo'

const DEBUG_FLAG = 'faceconnect.dev.debugPanel'

/** DEV ONLY: `?debug=1` shows the debug panel (`?debug=0` hides it), remembered for the tab. */
function debugPanelRequested(): boolean {
  if (!import.meta.env.DEV) return false
  const q = new URLSearchParams(window.location.search).get('debug')
  if (q === '1') sessionStorage.setItem(DEBUG_FLAG, '1')
  if (q === '0') sessionStorage.removeItem(DEBUG_FLAG)
  return sessionStorage.getItem(DEBUG_FLAG) === '1'
}

// Literal import.meta.env.DEV: the panel is dropped from production builds.
const LiveDebugPanel = import.meta.env.DEV
  ? lazy(() => import('../dev/LiveDebugPanel').then((m) => ({ default: m.LiveDebugPanel })))
  : null

/**
 * Full-screen camera view: the video covers the viewport, with only a status pill,
 * the speaker toggle, the face overlay and the floating nav on top. Without a picture
 * (stopped, waiting, connecting, error) a glass message sits on the pastel background.
 */
export function LivePage() {
  const t = useT()
  const session = useLiveSession()
  const { status, stream } = session.player
  const videoRef = useRef<HTMLVideoElement>(null)
  const previewRef = useRef<HTMLImageElement>(null)
  // DEV ONLY: picture from the local AI service (its webcam) instead of the WHEP stream.
  const devPreview = import.meta.env.DEV && env.devPreview && session.active

  const showVideo =
    devPreview || (stream !== null && (status === 'live' || status === 'reconnecting'))
  const mock = isMockFaces()
  // Autoplay policy: speech needs one tap. Hidden once unlocked (this page), or when the
  // user turned announcements off on purpose (the speaker toggle unlocks too).
  const showEnableSound = getSpeech().supported && !session.audioUnlocked && session.audioEnabled
  const detections = useFaceDetections({
    enabled: showVideo || (mock && session.active),
    live: session.faces,
  })

  return (
    <Page title={t.live.title} hideTitle className="p-0">
      {/* Video layer: edge to edge, under the nav and the safe areas */}
      <div className={cn('fixed inset-0 z-0 bg-ink', !showVideo && !mock && 'hidden')}>
        {devPreview ? (
          <img
            ref={previewRef}
            src={env.devPreviewUrl}
            alt={t.live.video}
            className="size-full object-cover"
          />
        ) : (
          <WhepVideo
            stream={stream}
            label={t.live.video}
            videoRef={videoRef}
            className="size-full object-cover"
          />
        )}
        <FaceOverlay detections={detections} videoRef={devPreview ? previewRef : videoRef} />
      </div>

      {!showVideo && <AmbientBackground variant="pastel" />}
      {!showVideo && (
        <div
          className={cn(
            'fixed inset-x-0 top-0 z-10 flex items-center justify-center px-5',
            showEnableSound
              ? 'bottom-[calc(10.5rem+env(safe-area-inset-bottom))]'
              : 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))]',
            mock && 'pointer-events-none [&>*]:pointer-events-auto',
          )}
        >
          <LiveStatePanel />
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] [&>*]:pointer-events-auto">
        <span>{session.active && <StreamStatusBadge status={status} overMedia />}</span>
      </div>

      {session.active && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(4.25rem+env(safe-area-inset-top))] z-20 px-4">
          <VoiceToasts toasts={session.voiceToasts} />
        </div>
      )}

      {showEnableSound && (
        <div className="fixed inset-x-0 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-5">
          <Button
            size="lg"
            icon={<SpeakerIcon />}
            onClick={session.enableSound}
            className="w-full max-w-sm shadow-glass"
          >
            {t.live.enableSound}
          </Button>
        </div>
      )}

      {LiveDebugPanel && debugPanelRequested() && (
        <div className="fixed top-[calc(4rem+env(safe-area-inset-top))] left-4 z-30">
          <Suspense fallback={null}>
            <LiveDebugPanel />
          </Suspense>
        </div>
      )}
    </Page>
  )
}
