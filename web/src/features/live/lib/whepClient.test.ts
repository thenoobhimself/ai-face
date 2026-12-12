import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WhepClient, type WhepDeps } from './whepClient'

/** Minimal RTCPeerConnection double driven by the test. */
class FakePC extends EventTarget {
  connectionState: RTCPeerConnectionState = 'new'
  iceGatheringState: RTCIceGatheringState = 'complete'
  localDescription: { type: 'offer'; sdp: string } | null = null
  remoteSdp: string | null = null
  closed = false
  bytes = 0
  ontrack: ((e: RTCTrackEvent) => void) | null = null
  onconnectionstatechange: (() => void) | null = null
  addTransceiver = vi.fn()
  createOffer = () => Promise.resolve({ type: 'offer' as const, sdp: 'v=0 offer' })
  setLocalDescription = (d: { type: 'offer'; sdp: string }) => {
    this.localDescription = d
    return Promise.resolve()
  }
  setRemoteDescription = (d: { sdp: string }) => {
    this.remoteSdp = d.sdp
    return Promise.resolve()
  }
  getStats = () =>
    Promise.resolve(
      new Map([['v', { type: 'inbound-rtp', kind: 'video', bytesReceived: this.bytes }]]),
    )
  close = () => {
    this.closed = true
  }
  setConnectionState(s: RTCPeerConnectionState) {
    this.connectionState = s
    this.onconnectionstatechange?.()
  }
}

const answer = (status = 201) =>
  new Response('v=0 answer', { status, headers: { Location: '/live/osmo/whep/session-1' } })

describe('WhepClient', () => {
  let pcs: FakePC[]
  let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>
  let client: WhepClient

  const make = (responses: Array<() => Response | Promise<Response>>) => {
    let i = 0
    fetchMock = vi.fn((_url: string, init?: RequestInit): Promise<Response> => {
      if (init?.method === 'DELETE') return Promise.resolve(new Response(null, { status: 200 }))
      const next = responses[Math.min(i++, responses.length - 1)]!
      return Promise.resolve(next())
    })
    const deps: Partial<WhepDeps> = {
      fetch: fetchMock as unknown as typeof fetch,
      createPeerConnection: () => {
        const pc = new FakePC()
        pcs.push(pc)
        return pc as unknown as RTCPeerConnection
      },
      random: () => 0.5, // no jitter
      baseUrl: () => 'https://app.test/camera',
    }
    client = new WhepClient(
      {
        url: '/live/osmo/whep',
        waitingRetryMs: 2000,
        minRetryMs: 1000,
        maxRetryMs: 8000,
        stallTimeoutMs: 6000,
      },
      deps,
    )
    return client
  }

  const posts = () =>
    fetchMock.mock.calls.filter(([, init]) => (init as RequestInit).method === 'POST')

  beforeEach(() => {
    vi.useFakeTimers()
    pcs = []
  })
  afterEach(() => {
    client.stop()
    vi.useRealTimers()
  })

  it('connects: POSTs the SDP offer, applies the answer, goes live on "connected"', async () => {
    make([() => answer()]).start()
    expect(client.getState().status).toBe('connecting')
    await vi.advanceTimersByTimeAsync(0)

    const [url, init] = posts()[0]!
    expect(url).toBe('https://app.test/live/osmo/whep')
    expect(init).toMatchObject({
      method: 'POST',
      body: 'v=0 offer',
      headers: { 'Content-Type': 'application/sdp' },
    })
    expect(pcs[0]!.remoteSdp).toBe('v=0 answer')

    pcs[0]!.setConnectionState('connected')
    expect(client.getState()).toMatchObject({ status: 'live', failure: null })
  })

  it('404 = camera offline: "waiting", polled every 2 s until the camera starts', async () => {
    make([
      () => new Response('', { status: 404 }),
      () => new Response('', { status: 404 }),
      () => answer(),
    ]).start()
    await vi.advanceTimersByTimeAsync(0)
    expect(client.getState()).toMatchObject({ status: 'waiting', failure: 'camera_offline' })

    await vi.advanceTimersByTimeAsync(2000)
    expect(posts()).toHaveLength(2)
    expect(client.getState().status).toBe('waiting')

    await vi.advanceTimersByTimeAsync(2000)
    expect(posts()).toHaveLength(3)
    pcs[2]!.setConnectionState('connected')
    expect(client.getState().status).toBe('live')
  })

  it('network errors retry with exponential backoff', async () => {
    make([() => Promise.reject(new TypeError('Failed to fetch'))]).start()
    await vi.advanceTimersByTimeAsync(0)
    expect(client.getState()).toMatchObject({ status: 'reconnecting', failure: 'network' })

    await vi.advanceTimersByTimeAsync(999)
    expect(posts()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1) // 1 s
    expect(posts()).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(2000) // 2 s
    expect(posts()).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(4000) // 4 s
    expect(posts()).toHaveLength(4)
  })

  it('reconnects after the connection fails, closing the old peer and its WHEP session', async () => {
    make([() => answer()]).start()
    await vi.advanceTimersByTimeAsync(0)
    pcs[0]!.setConnectionState('connected')

    pcs[0]!.setConnectionState('failed')
    expect(client.getState()).toMatchObject({ status: 'reconnecting', stream: null })
    expect(pcs[0]!.closed).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('https://app.test/live/osmo/whep/session-1', {
      method: 'DELETE',
      keepalive: true,
    })

    await vi.advanceTimersByTimeAsync(1000)
    expect(pcs).toHaveLength(2)
  })

  it('gives "disconnected" a grace period before reconnecting', async () => {
    make([() => answer()]).start()
    await vi.advanceTimersByTimeAsync(0)
    pcs[0]!.setConnectionState('connected')

    pcs[0]!.setConnectionState('disconnected')
    await vi.advanceTimersByTimeAsync(2000)
    pcs[0]!.setConnectionState('connected') // recovered by itself
    await vi.advanceTimersByTimeAsync(5000)
    expect(client.getState().status).toBe('live')
    expect(pcs).toHaveLength(1)
  })

  it('reconnects when video bytes stop arriving (stall)', async () => {
    make([() => answer()]).start()
    await vi.advanceTimersByTimeAsync(0)
    pcs[0]!.setConnectionState('connected')
    pcs[0]!.bytes = 1000
    await vi.advanceTimersByTimeAsync(2000)
    expect(client.getState().status).toBe('live')
    await vi.advanceTimersByTimeAsync(8000) // bytes frozen for > 6 s
    expect(client.getState().status).toBe('reconnecting')
  })

  it('401/403 is fatal (no retry loop) until retry is requested', async () => {
    make([() => new Response('', { status: 401 }), () => answer()]).start()
    await vi.advanceTimersByTimeAsync(0)
    expect(client.getState()).toMatchObject({ status: 'error', failure: 'unauthorized' })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(posts()).toHaveLength(1)

    client.reconnectNow(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(posts()).toHaveLength(2)
  })

  it('reconnectNow skips the backoff wait but leaves a live session alone', async () => {
    make([() => Promise.reject(new TypeError('offline')), () => answer()]).start()
    await vi.advanceTimersByTimeAsync(0)
    client.reconnectNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(posts()).toHaveLength(2)
    pcs[1]!.setConnectionState('connected')

    client.reconnectNow()
    expect(pcs).toHaveLength(2)
    expect(client.getState().status).toBe('live')
  })

  it('stop() returns to idle and ignores late callbacks of the old attempt', async () => {
    make([() => answer()]).start()
    await vi.advanceTimersByTimeAsync(0)
    const old = pcs[0]!
    client.stop()
    old.onconnectionstatechange?.() // detached: no effect
    expect(client.getState()).toEqual({ status: 'idle', failure: null, stream: null })
    expect(old.closed).toBe(true)
  })

  it('unsupported browser: fatal error', async () => {
    make([() => answer()])
    client = new WhepClient(
      { url: '/x' },
      {
        fetch: fetchMock as unknown as typeof fetch,
        createPeerConnection: () => {
          throw new ReferenceError('RTCPeerConnection is not defined')
        },
      },
    )
    client.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(client.getState()).toMatchObject({ status: 'error', failure: 'unsupported' })
  })
})
