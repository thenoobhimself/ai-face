import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Read from disk: Vitest replaces CSS imports with empty modules.
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')

/** Reads `--color-<name>: #rrggbb` from the Tailwind @theme in index.css. */
function token(name: string): string {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(css)
  if (!match?.[1]) throw new Error(`missing token --color-${name}`)
  return match[1]
}

const channel = (v: number) => {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
/** WCAG 2.x contrast ratio. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const WHITE = '#ffffff'
const backgrounds = { bg: token('bg'), 'bg-warm': token('bg-warm'), white: WHITE }

describe('theme contrast (WCAG)', () => {
  it('computes known ratios', () => {
    expect(contrast('#000000', WHITE)).toBeCloseTo(21, 1)
    expect(contrast(WHITE, WHITE)).toBeCloseTo(1, 5)
  })

  it.each(Object.entries(backgrounds))('body text is AAA (>= 7:1) on %s', (_, bg) => {
    expect(contrast(token('ink'), bg)).toBeGreaterThanOrEqual(7)
  })

  it.each(['ink-2', 'ink-muted', 'ink-subtle'])('secondary text %s is >= 4.5:1', (name) => {
    for (const bg of Object.values(backgrounds)) {
      expect(contrast(token(name), bg)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('white text on primary (and its hover) is >= 4.5:1', () => {
    expect(contrast(token('accent-ink'), token('accent'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token('accent-ink'), token('accent-hover'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(WHITE, token('danger-strong'))).toBeGreaterThanOrEqual(4.5)
  })

  it('teal links and the active nav label are >= 4.5:1', () => {
    expect(contrast(token('accent'), token('bg'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token('accent'), token('accent-soft'))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(['success', 'warning', 'danger', 'info'])('status %s text is >= 4.5:1', (name) => {
    expect(contrast(token(name), token('bg'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(name), WHITE)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(['success', 'danger', 'info'])(
    'status %s text on its soft background is >= 4.5:1',
    (name) => {
      expect(contrast(token(name), token(`${name}-soft`))).toBeGreaterThanOrEqual(4.5)
    },
  )

  it.each(['amber', 'blue', 'teal', 'rose', 'coral', 'purple'])(
    'signature %s text variant is >= 4.5:1 on light backgrounds',
    (key) => {
      expect(contrast(token(`sig-${key}-ink`), token('bg'))).toBeGreaterThanOrEqual(4.5)
      expect(contrast(token(`sig-${key}-ink`), WHITE)).toBeGreaterThanOrEqual(4.5)
    },
  )

  it('uses the Okabe-Ito palette for signature colours', () => {
    const okabeIto = ['#e69f00', '#0072b2', '#009e73', '#cc79a7', '#d55e00', '#56b4e9']
    const used = ['amber', 'blue', 'teal', 'rose', 'coral', 'purple'].map((k) =>
      token(`sig-${k}`).toLowerCase(),
    )
    expect(used.sort()).toEqual([...okabeIto].sort())
  })
})
