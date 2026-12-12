/**
 * Framework-agnostic WHEP (WebRTC-HTTP Egress Protocol) player, ported from
 * docs/whep-player-reference.html and hardened:
 * - typed state machine (idle | connecting | waiting | live | reconnecting | error)
 * - 404 = camera not publishing yet -> "waiting", polled at a fixed short interval
 * - other failures -> exponential backoff with jitter
 * - grace period on ICE "disconnected" (often recovers by itself)
 * - stall watchdog: "connected" but no video bytes -> reconnect
 * - WHEP session DELETE on teardown (frees the server session)
 * - every async step is tagged with a generation number: late callbacks from an old
 *   attempt can never corrupt the current one
 *
 * Browser lifecycle (online, visibility, network change) is wired by useWhepPlayer.
 */
import { backoffDelay } from '@/shared/lib/backoff'
import type { StreamStatus } from '../types'

export type WhepFailure = 'camera_offline' | 'network' | 'server' | 'unauthorized' | 'unsupported'

export interface WhepState {
  status: StreamStatus
  /** Why we are waiting / reconnecting / in error. null when idle, connecting or live. */
  failure: WhepFailure | null
  stream: MediaStream | null
}

export interface WhepClientOptions {
  /** WHEP endpoint, relative or absolute (e.g. /live/osmo/whep). */
  url: string
  /** Poll interval while the camera is offline (404). */
  waitingRetryMs?: number
  minRetryMs?: number
  maxRetryMs?: number
  iceGatheringTimeoutMs?: number
  /** Max time between the SDP answer and "connected" (UDP/TCP 8189 blocked...). */
  connectTimeoutMs?: number
  disconnectGraceMs?: number
  /** "live" but no new video bytes for this long -> reconnect. 0 disables. */
  stallTimeoutMs?: number
  statsIntervalMs?: number
}

export interface WhepDeps {
  fetch: typeof fetch
  createPeerConnection: () => RTCPeerConnection
  random: () => number
  baseUrl: () => string
}

const defaultDeps = (): WhepDeps => ({
  fetch: (...args) => globalThis.fetch(...args),
  createPeerConnection: () => new RTCPeerConnection(),
  random: Math.random,
  baseUrl: () => globalThis.location.href,
})

const IDLE: WhepState = { status: 'idle', failure: null, stream: null }

type Timer = ReturnType<typeof setTimeout>

export class WhepClient {
  private readonly opts: Required<WhepClientOptions>
  private readonly deps: WhepDeps
  private state: WhepState = IDLE
  private readonly listeners = new Set<() => void>()

  private running = false
  private gen = 0
  private attempt = 0
  private pc: RTCPeerConnection | null = null
  private abort: AbortController | null = null
  private sessionUrl: string | null = null
  private retryTimer: Timer | null = null
  private connectTimer: Timer | null = null
  private graceTimer: Timer | null = null
  private statsTimer: Timer | null = null

  constructor(options: WhepClientOptions, deps: Partial<WhepDeps> = {}) {
    this.opts = {
      waitingRetryMs: 2000,
      minRetryMs: 1000,
      maxRetryMs: 10_000,
      iceGatheringTimeoutMs: 2000,
      connectTimeoutMs: 10_000,
      disconnectGraceMs: 3000,
      stallTimeoutMs: 8000,
      statsIntervalMs: 2000,
      ...options,
    }
    this.deps = { ...defaultDeps(), ...deps }
  }

  // ---- store API (useSyncExternalStore) -------------------------------------------

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly getState = (): WhepState => this.state

  private setState(patch: Partial<WhepState>): void {
    const next = { ...this.state, ...patch }
    if (
      next.status === this.state.status &&
      next.failure === this.state.failure &&
      next.stream === this.state.stream
    ) {
      return
    }
    this.state = next
    for (const l of this.listeners) l()
  }

  // ---- public controls ------------------------------------------------------------

  start(): void {
    if (this.running) return
    this.running = true
    this.attempt = 0
    void this.connect('connecting')
  }

  stop(): void {
    this.running = false
    this.teardown()
    this.setState(IDLE)
  }

  /**
   * Drop the current attempt and connect again right away (network came back, app
   * returned to the foreground, user pressed "retry"). Keeps a live session untouched
   * unless `force` is true.
   */
  reconnectNow(force = false): void {
    if (!this.running) return
    if (this.state.status === 'live' && !force) return
    this.teardown()
    this.attempt = 0
    const status = this.state.status === 'waiting' ? 'waiting' : 'reconnecting'
    void this.connect(status)
  }

  // ---- connection -----------------------------------------------------------------

  private async connect(status: StreamStatus): Promise<void> {
    const gen = ++this.gen
    this.setState({ status })

    let pc: RTCPeerConnection
    try {
      pc = this.deps.createPeerConnection()
    } catch {
      // No WebRTC in this browser (ReferenceError) or blocked by policy.
      this.fail(gen, 'unsupported', true)
      return
    }
    this.pc = pc

    // Video only: the app never plays the camera audio (the AI server uses it).
    pc.addTransceiver('video', { direction: 'recvonly' })
    pc.ontrack = (e) => {
      if (gen !== this.gen) return
      this.setState({ stream: e.streams[0] ?? new MediaStream([e.track]) })
    }
    pc.onconnectionstatechange = () => this.onConnectionState(gen, pc)

    try {
      await pc.setLocalDescription(await pc.createOffer())
      await waitIceGathering(pc, this.opts.iceGatheringTimeoutMs)
      if (gen !== this.gen) return

      this.abort = new AbortController()
      const url = new URL(this.opts.url, this.deps.baseUrl()).href
      const res = await this.deps.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/sdp' },
        body: pc.localDescription?.sdp ?? '',
        signal: this.abort.signal,
      })
      if (gen !== this.gen) return

      if (res.status === 404) return this.fail(gen, 'camera_offline')
      if (res.status === 401 || res.status === 403) return this.fail(gen, 'unauthorized', true)
      if (!res.ok) return this.fail(gen, 'server')

      const location = res.headers.get('Location')
      this.sessionUrl = location ? new URL(location, url).href : null
      const answer = await res.text()
      if (gen !== this.gen) return
      await pc.setRemoteDescription({ type: 'answer', sdp: answer })
      if (gen !== this.gen) return

      this.connectTimer = setTimeout(() => {
        if (pc.connectionState !== 'connected') this.fail(gen, 'network')
      }, this.opts.connectTimeoutMs)
    } catch {
      // Aborted by teardown (gen changed) or network error.
      this.fail(gen, 'network')
    }
  }

  private onConnectionState(gen: number, pc: RTCPeerConnection): void {
    if (gen !== this.gen) return
    switch (pc.connectionState) {
      case 'connected':
        this.clearTimer('connectTimer')
        this.clearTimer('graceTimer')
        this.attempt = 0
        this.setState({ status: 'live', failure: null })
        this.watchStall(gen, pc)
        break
      case 'disconnected':
        if (!this.graceTimer) {
          this.graceTimer = setTimeout(() => {
            this.graceTimer = null
            if (pc.connectionState !== 'connected') this.fail(gen, 'network')
          }, this.opts.disconnectGraceMs)
        }
        break
      case 'failed':
      case 'closed':
        this.fail(gen, 'network')
        break
      default:
        break
    }
  }

  /** "connected" is not enough: make sure video bytes keep arriving. */
  private watchStall(gen: number, pc: RTCPeerConnection): void {
    if (this.opts.stallTimeoutMs <= 0) return
    let lastBytes = -1
    let lastChange = Date.now()
    const tick = async () => {
      if (gen !== this.gen) return
      try {
        const bytes = await videoBytesReceived(pc)
        if (gen !== this.gen) return
        const now = Date.now()
        if (bytes !== lastBytes) {
          lastBytes = bytes
          lastChange = now
        } else if (now - lastChange >= this.opts.stallTimeoutMs) {
          this.fail(gen, 'network')
          return
        }
      } catch {
        // getStats unsupported: watchdog disabled
        return
      }
      this.statsTimer = setTimeout(() => void tick(), this.opts.statsIntervalMs)
    }
    this.statsTimer = setTimeout(() => void tick(), this.opts.statsIntervalMs)
  }

  private fail(gen: number, failure: WhepFailure, fatal = false): void {
    if (gen !== this.gen || !this.running) return
    this.teardown()

    if (fatal) {
      this.setState({ status: 'error', failure, stream: null })
      return
    }

    const status: StreamStatus = failure === 'camera_offline' ? 'waiting' : 'reconnecting'
    this.setState({ status, failure, stream: null })

    const delay =
      failure === 'camera_offline'
        ? this.opts.waitingRetryMs
        : backoffDelay(this.attempt++, this.opts.minRetryMs, this.opts.maxRetryMs, this.deps.random)
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      if (this.running) void this.connect(status)
    }, delay)
  }

  /** Close everything from the current attempt and invalidate its callbacks. */
  private teardown(): void {
    this.gen++
    this.abort?.abort()
    this.abort = null
    this.clearTimer('retryTimer')
    this.clearTimer('connectTimer')
    this.clearTimer('graceTimer')
    this.clearTimer('statsTimer')
    if (this.pc) {
      this.pc.ontrack = null
      this.pc.onconnectionstatechange = null
      this.pc.close()
      this.pc = null
    }
    if (this.sessionUrl) {
      // keepalive: still sent if the page is being closed
      this.deps.fetch(this.sessionUrl, { method: 'DELETE', keepalive: true }).catch(() => undefined)
      this.sessionUrl = null
    }
  }

  private clearTimer(name: 'retryTimer' | 'connectTimer' | 'graceTimer' | 'statsTimer'): void {
    const t = this[name]
    if (t !== null) clearTimeout(t)
    this[name] = null
  }
}

function waitIceGathering(pc: RTCPeerConnection, timeoutMs: number): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener('icegatheringstatechange', check)
      clearTimeout(timer)
      resolve()
    }
    const check = () => {
      if (pc.iceGatheringState === 'complete') done()
    }
    const timer = setTimeout(done, timeoutMs)
    pc.addEventListener('icegatheringstatechange', check)
  })
}

async function videoBytesReceived(pc: RTCPeerConnection): Promise<number> {
  const stats = await pc.getStats()
  let bytes = 0
  stats.forEach((report: { type?: string; kind?: string; bytesReceived?: number }) => {
    if (report.type === 'inbound-rtp' && report.kind === 'video') bytes += report.bytesReceived ?? 0
  })
  return bytes
}
