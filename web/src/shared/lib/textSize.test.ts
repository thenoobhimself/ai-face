import { afterEach, describe, expect, it } from 'vitest'
import { applyTextSize, restoreTextSize, TEXT_SCALE } from './textSize'

afterEach(() => {
  document.documentElement.style.fontSize = ''
  localStorage.clear()
})

describe('text size scale', () => {
  it('maps Normal / Grand / Très grand to 100% / 115% / 130%', () => {
    expect(TEXT_SCALE).toEqual({ normal: 1, large: 1.15, xlarge: 1.3 })
    applyTextSize('large')
    expect(document.documentElement.style.fontSize).toBe('115%')
    applyTextSize('xlarge')
    expect(document.documentElement.style.fontSize).toBe('130%')
    applyTextSize('normal')
    expect(document.documentElement.style.fontSize).toBe('')
  })

  it('restores the last size on load', () => {
    applyTextSize('xlarge')
    document.documentElement.style.fontSize = ''
    restoreTextSize()
    expect(document.documentElement.style.fontSize).toBe('130%')
  })
})
