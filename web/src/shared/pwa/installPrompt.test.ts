import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { promptInstall, useInstallState } from './installPrompt'

describe('install prompt', () => {
  it('captures beforeinstallprompt and shows the native dialog on demand', async () => {
    const { result } = renderHook(() => useInstallState())
    expect(result.current.canPrompt).toBe(false)

    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn(() => Promise.resolve()),
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    })
    act(() => {
      window.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(true)
    expect(result.current.canPrompt).toBe(true)

    let accepted = false
    await act(async () => {
      accepted = await promptInstall()
    })
    expect(event.prompt).toHaveBeenCalledOnce()
    expect(accepted).toBe(true)
    expect(result.current.canPrompt).toBe(false)

    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })
    expect(result.current.installed).toBe(true)
  })
})
