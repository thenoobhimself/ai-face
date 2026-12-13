import type { TextSize } from '@/services'

/** Root font-size scale: every rem-based size (text, spacing, targets) follows it. */
export const TEXT_SCALE: Record<TextSize, number> = { normal: 1, large: 1.15, xlarge: 1.3 }

const STORAGE_KEY = 'faceconnect.textSize'

function isTextSize(value: unknown): value is TextSize {
  return typeof value === 'string' && value in TEXT_SCALE
}

/**
 * Applies the text size to <html> and remembers it (a display preference, no personal
 * data) so the next load starts at the right size before settings are fetched.
 */
export function applyTextSize(size: TextSize, root: HTMLElement = document.documentElement) {
  root.style.fontSize = size === 'normal' ? '' : `${Math.round(TEXT_SCALE[size] * 100)}%`
  try {
    localStorage.setItem(STORAGE_KEY, size)
  } catch {
    // storage unavailable (private mode): the size still applies to this page
  }
}

/** Startup: re-applies the last text size (called once from main.tsx). */
export function restoreTextSize() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (isTextSize(saved) && saved !== 'normal') applyTextSize(saved)
  } catch {
    // ignore
  }
}
