/**
 * Auto-reconnecting WebSocket client for AI recognition events.
 * Framework-agnostic; useAiEvents binds it to React and the browser lifecycle.
 */
import { backoffDelay } from '@/shared/lib/backoff'
import type { AiEvent, AiTracksMessage } from '../types'
import { parseAiMessage } from './parseAiEvent'

export type AiConnectionStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'mock'

export interface AiEventsClientOptions {
  url: string
  onEvent: (event: AiEvent) => void
  /** All faces in view, several times a second (boxes on /camera). */
  onTracks?: (message: AiTracksMessage) => void
  minRetryMs?: number
  maxRetryMs?: number
  createSocket?: (url: string) => WebSocket
  random?: () => number
}

export class AiEventsClient {
  private status: AiConnectionStatus = 'idle'
  private readonly listeners = new Set<(s: AiConnectionStatus) => void>()
  private socket: WebSocket | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private attempt = 0
  private running = false
  private readonly opts: Required<AiEventsClientOptions>

  constructor(options: AiEventsClientOptions) {
    this.opts = {
      minRetryMs: 1000,
      maxRetryMs: 30_000,
      createSocket: (url) => new WebSocket(url),
      random: Math.random,
      onTracks: () => {},
      ...options,
    }
  }

  subscribe(listener: (s: AiConnectionStatus) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getStatus(): AiConnectionStatus {
    return this.status
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.attempt = 0
    this.open('connecting')
  }

  stop(): void {
    this.running = false
    this.close()
    this.setStatus('idle')
  }

  /** Reconnect immediately if not connected (network back, app foregrounded). */
  reconnectNow(): void {
    if (!this.running || this.status === 'open') return
    this.close()
    this.attempt = 0
    this.open('reconnecting')
  }

  private setStatus(s: AiConnectionStatus): void {
    if (s === this.status) return
    this.status = s
    for (const l of this.listeners) l(s)
  }

  private open(status: AiConnectionStatus): void {
    this.setStatus(status)
    let ws: WebSocket
    try {
      ws = this.opts.createSocket(this.opts.url)
    } catch {
      this.scheduleRetry()
      return
    }
    this.socket = ws
    ws.onopen = () => {
      if (this.socket !== ws) return
      this.attempt = 0
      this.setStatus('open')
    }
    ws.onmessage = (e: MessageEvent) => {
      if (this.socket !== ws) return
      for (const message of parseAiMessage(e.data)) {
        if (message.type === 'tracks') this.opts.onTracks(message)
        else this.opts.onEvent(message)
      }
    }
    ws.onclose = () => {
      if (this.socket !== ws) return
      this.socket = null
      this.scheduleRetry()
    }
    // onerror is always followed by onclose
  }

  private scheduleRetry(): void {
    if (!this.running) return
    this.setStatus('reconnecting')
    const delay = backoffDelay(
      this.attempt++,
      this.opts.minRetryMs,
      this.opts.maxRetryMs,
      this.opts.random,
    )
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      if (this.running) this.open('reconnecting')
    }, delay)
  }

  private close(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
    const ws = this.socket
    this.socket = null
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = null
      if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) ws.close()
    }
  }
}
