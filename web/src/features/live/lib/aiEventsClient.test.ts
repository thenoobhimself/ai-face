import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AiEventsClient } from './aiEventsClient'

class FakeSocket {
  static CONNECTING = 0
  static OPEN = 1
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  close = vi.fn()
  open() {
    this.readyState = 1
    this.onopen?.()
  }
  drop() {
    this.readyState = 3
    this.onclose?.()
  }
}

describe('AiEventsClient', () => {
  let sockets: FakeSocket[]
  let events: unknown[]
  let client: AiEventsClient

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', FakeSocket)
    sockets = []
    events = []
    client = new AiEventsClient({
      url: 'wss://app.test/ai/ws',
      onEvent: (e) => events.push(e),
      random: () => 0.5,
      createSocket: () => {
        const s = new FakeSocket()
        sockets.push(s)
        return s as unknown as WebSocket
      },
    })
  })
  afterEach(() => {
    client.stop()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('forwards valid events only', () => {
    client.start()
    sockets[0]!.open()
    expect(client.getStatus()).toBe('open')
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'face', person_id: 'p1', confidence: 0.9, time: 1 }),
    })
    sockets[0]!.onmessage?.({ data: 'garbage' })
    expect(events).toHaveLength(1)
  })

  it('reconnects with backoff after the socket closes', async () => {
    client.start()
    sockets[0]!.drop()
    expect(client.getStatus()).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets).toHaveLength(2)
    sockets[1]!.drop()
    await vi.advanceTimersByTimeAsync(1999)
    expect(sockets).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(sockets).toHaveLength(3)
  })

  it('stop() closes the socket and never reconnects', async () => {
    client.start()
    sockets[0]!.open()
    client.stop()
    expect(sockets[0]!.close).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sockets).toHaveLength(1)
    expect(client.getStatus()).toBe('idle')
  })
})
