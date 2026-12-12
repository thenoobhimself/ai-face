import { describe, expect, it } from 'vitest'
import type { CircleMember } from '@/services'
import { coverTransform, labelPlacement, toScreenBox, tracksToDetections } from './faceDetections'

describe('coverTransform', () => {
  it('crops the sides of a 16:9 video in a portrait viewport', () => {
    const t = coverTransform(1920, 1080, 390, 844)
    expect(t.scale).toBeCloseTo(844 / 1080)
    expect(t.height).toBeCloseTo(844)
    expect(t.width).toBeCloseTo(1500.44, 1)
    expect(t.offsetY).toBeCloseTo(0)
    expect(t.offsetX).toBeCloseTo((390 - 1500.44) / 2, 1)
  })

  it('crops top and bottom of a 4:3 video in a wide viewport', () => {
    const t = coverTransform(640, 480, 1600, 900)
    expect(t.width).toBeCloseTo(1600)
    expect(t.height).toBeCloseTo(1200)
    expect(t.offsetX).toBeCloseTo(0)
    expect(t.offsetY).toBeCloseTo(-150)
  })

  it('falls back to the element size before the first frame', () => {
    expect(coverTransform(0, 0, 400, 300)).toEqual({
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      width: 400,
      height: 300,
    })
  })
})

describe('toScreenBox', () => {
  it('maps the centre of the frame to the centre of the element', () => {
    const t = coverTransform(1920, 1080, 390, 844)
    const b = toScreenBox([0.45, 0.4, 0.55, 0.6], t)
    expect(b.x + b.width / 2).toBeCloseTo(195)
    expect(b.y + b.height / 2).toBeCloseTo(422)
    expect(b.height).toBeCloseTo(0.2 * 844)
  })

  it('accepts inverted corners', () => {
    const t = coverTransform(100, 100, 100, 100)
    expect(toScreenBox([0.6, 0.6, 0.2, 0.2], t)).toEqual({ x: 20, y: 20, width: 40, height: 40 })
  })
})

describe('labelPlacement', () => {
  it('goes below when the box touches the top', () => {
    expect(labelPlacement({ x: 0, y: 30, width: 50, height: 50 }, 32, 0)).toBe('below')
    expect(labelPlacement({ x: 0, y: 200, width: 50, height: 50 }, 32, 0)).toBe('above')
  })
})

describe('tracksToDetections', () => {
  const sami: CircleMember = {
    id: 'p_sami',
    displayName: 'Sami',
    relationship: 'family',
    enrolledAt: '2026-12-01T00:00:00Z',
    photoCount: 4,
    color: 'teal',
  }
  const label = (r: string) => `rel:${r}`

  it('names circle members, keeps unknown and pending faces anonymous', () => {
    const out = tracksToDetections(
      [
        { track_id: 1, status: 'known', person_id: 'p_sami', bbox: [0.1, 0.1, 0.2, 0.3] },
        { track_id: 2, status: 'unknown', person_id: null, bbox: [0.5, 0.1, 0.6, 0.3] },
        { track_id: 3, status: 'pending', person_id: null, bbox: [0.7, 0.1, 0.8, 0.3] },
      ],
      [sami],
      label,
    )
    expect(out).toEqual([
      {
        id: 't1',
        bbox: [0.1, 0.1, 0.2, 0.3],
        status: 'known',
        personId: 'p_sami',
        name: 'Sami',
        relation: 'rel:family',
        color: 'teal',
      },
      { id: 't2', bbox: [0.5, 0.1, 0.6, 0.3], status: 'unknown' },
      { id: 't3', bbox: [0.7, 0.1, 0.8, 0.3], status: 'pending' },
    ])
  })

  it('shows a "known" person outside the circle as unknown (revoked member)', () => {
    const [d] = tracksToDetections(
      [{ track_id: 9, status: 'known', person_id: 'p_gone', bbox: [0, 0, 0.1, 0.1] }],
      [sami],
      label,
    )
    expect(d).toEqual({ id: 't9', bbox: [0, 0, 0.1, 0.1], status: 'unknown' })
  })
})
