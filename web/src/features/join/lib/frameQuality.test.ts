import { describe, expect, it } from 'vitest'
import { guidanceFor, measureFrame, QUALITY } from './frameQuality'

function frame(w: number, h: number, pixel: (x: number, y: number) => number) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = pixel(x, y)
      const i = (y * w + x) * 4
      data[i] = data[i + 1] = data[i + 2] = v
      data[i + 3] = 255
    }
  return data
}

const good = { brightness: 120, sharpness: 500 }
const centered = { x: 0.3, y: 0.25, width: 0.4, height: 0.5 }

describe('measureFrame', () => {
  it('measures brightness and separates flat from detailed images', () => {
    const flat = measureFrame(
      frame(40, 30, () => 128),
      40,
      30,
    )
    expect(flat.brightness).toBeCloseTo(128, 0)
    expect(flat.sharpness).toBeCloseTo(0, 5)

    const checker = measureFrame(
      frame(40, 30, (x, y) => ((x + y) % 2 ? 255 : 0)),
      40,
      30,
    )
    expect(checker.sharpness).toBeGreaterThan(QUALITY.minSharpness)
  })
})

describe('guidanceFor', () => {
  it('checks light first, then the face, then blur', () => {
    expect(guidanceFor({ brightness: 20, sharpness: 500 }, [centered])).toBe('too_dark')
    expect(guidanceFor({ brightness: 240, sharpness: 500 }, [centered])).toBe('too_bright')
    expect(guidanceFor(good, [])).toBe('no_face')
    expect(guidanceFor(good, [centered, centered])).toBe('many_faces')
    expect(guidanceFor(good, [{ x: 0.45, y: 0.4, width: 0.1, height: 0.15 }])).toBe('too_far')
    expect(guidanceFor(good, [{ x: 0, y: 0.25, width: 0.4, height: 0.5 }])).toBe('off_center')
    expect(guidanceFor({ brightness: 120, sharpness: 5 }, [centered])).toBe('blurry')
    expect(guidanceFor(good, [centered])).toBe('ok')
  })

  it('without face detection, only light and blur are checked', () => {
    expect(guidanceFor(good, null)).toBe('ok')
    expect(guidanceFor({ brightness: 120, sharpness: 5 }, null)).toBe('blurry')
  })
})
