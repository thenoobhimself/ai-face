import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// jsdom does not implement scrolling (used by <ScrollRestoration>).
window.scrollTo = vi.fn()

// jsdom: minimal <dialog> support (showModal/close + close event).
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
}

// jsdom has no object URLs (photo thumbnails).
if (!('createObjectURL' in URL)) {
  let n = 0
  Object.assign(URL, {
    createObjectURL: () => `blob:test/${++n}`,
    revokeObjectURL: () => undefined,
  })
}

// jsdom has no ResizeObserver (face overlay geometry).
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  window.sessionStorage.clear()
})
