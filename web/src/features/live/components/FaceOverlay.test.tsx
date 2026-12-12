import { render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import type { Detection } from '../lib/faceDetections'
import { FaceOverlay } from './FaceOverlay'

function fakeVideo(): HTMLVideoElement {
  const video = document.createElement('video')
  Object.defineProperties(video, {
    clientWidth: { value: 390 },
    clientHeight: { value: 844 },
    videoWidth: { value: 1920 },
    videoHeight: { value: 1080 },
  })
  return video
}

const sami: Detection = {
  id: 'f1',
  bbox: [0.45, 0.4, 0.55, 0.6],
  personId: 'p_sami',
  name: 'Sami',
  relation: 'Ton frère',
  color: 'amber',
}
const unknown: Detection = { id: 'f2', bbox: [0.5, 0.01, 0.55, 0.08] }

describe('FaceOverlay', () => {
  it('draws a labelled box for a known face, "Inconnu" for others, and announces the name', () => {
    const videoRef = createRef<HTMLVideoElement>() as { current: HTMLVideoElement | null }
    videoRef.current = fakeVideo()
    const { container, rerender } = render(<FaceOverlay detections={[]} videoRef={videoRef} />)

    rerender(<FaceOverlay detections={[sami, unknown]} videoRef={videoRef} />)
    expect(screen.getByText('Sami')).toBeInTheDocument()
    expect(screen.getByText('Ton frère')).toBeInTheDocument()
    expect(screen.getByText('Inconnu')).toBeInTheDocument()

    // centred face, mapped through object-fit: cover (20% of an 844px-tall screen)
    const box = screen.getByText('Sami').closest<HTMLElement>('[style]')!
    expect(parseFloat(box.style.height)).toBeCloseTo(0.2 * 844)

    // the face at the very top gets its label below the box
    expect(screen.getByText('Inconnu').className).toContain('top-full')
    expect(screen.getByText('Sami').parentElement!.className).toContain('bottom-full')

    const live = container.querySelector('[aria-live="polite"]')!
    expect(live).toHaveTextContent('Sami, Ton frère')
  })

  it('draws a pending face as a faint box without any label', () => {
    const videoRef = createRef<HTMLVideoElement>() as { current: HTMLVideoElement | null }
    videoRef.current = fakeVideo()
    const pending: Detection = { id: 'f3', bbox: [0.4, 0.4, 0.5, 0.6], status: 'pending' }
    const { container } = render(<FaceOverlay detections={[pending]} videoRef={videoRef} />)
    expect(screen.queryByText('Inconnu')).not.toBeInTheDocument()
    expect(container.querySelector('.border-white\\/35')).not.toBeNull()
  })

  it('shows the "visage + voix" badge when face and voice agreed', () => {
    const videoRef = createRef<HTMLVideoElement>() as { current: HTMLVideoElement | null }
    videoRef.current = fakeVideo()
    const { rerender } = render(<FaceOverlay detections={[sami]} videoRef={videoRef} />)
    expect(screen.queryByText('visage + voix')).not.toBeInTheDocument()
    rerender(<FaceOverlay detections={[{ ...sami, voiceMatch: true }]} videoRef={videoRef} />)
    expect(screen.getByText('visage + voix')).toBeInTheDocument()
  })
})
