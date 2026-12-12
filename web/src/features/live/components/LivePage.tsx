import { useRef } from 'react'
import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { Page } from '@/shared/ui'
import { isMockFaces, useFaceDetections } from '../hooks/useFaceDetections'
import { FaceOverlay } from './FaceOverlay'
import { LiveStatePanel } from './LiveStatePanel'
import { useLiveSession } from './liveSessionContext'
import { SpeakerToggle } from './SpeakerToggle'
import { StreamStatusBadge } from './StreamStatusBadge'
import { WhepVideo } from './WhepVideo'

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

  const showVideo = stream !== null && (status === 'live' || status === 'reconnecting')
  const mock = isMockFaces()
  const detections = useFaceDetections({ enabled: showVideo || (mock && session.active) })

  return (
    <Page title={t.live.title} hideTitle className="p-0">
      {/* Video layer: edge to edge, under the nav and the safe areas */}
      <div className={cn('fixed inset-0 z-0 bg-ink', !showVideo && !mock && 'hidden')}>
        <WhepVideo
          stream={stream}
          label={t.live.video}
          videoRef={videoRef}
          className="size-full object-cover"
        />
        <FaceOverlay detections={detections} videoRef={videoRef} />
      </div>

      {!showVideo && (
        <div
          className={cn(
            'fixed inset-x-0 top-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-10 flex items-center justify-center px-5',
            mock && 'pointer-events-none [&>*]:pointer-events-auto',
          )}
        >
          <LiveStatePanel />
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] [&>*]:pointer-events-auto">
        <span>{session.active && <StreamStatusBadge status={status} overMedia />}</span>
        <SpeakerToggle enabled={session.audioEnabled} onChange={session.setAudioEnabled} />
      </div>
    </Page>
  )
}
