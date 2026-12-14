'use client'

import { VENUES } from '@/config/site'

/**
 * One shared websocket to Pacifica for live prices, books, trades and candles. Streaming costs no rate-limit
 * credits. The socket opens with the first subscription, closes shortly after the last one goes, reconnects
 * with backoff and sends the heartbeat the venue asks for. Public market data only.
 */
export type StreamParams = { source: 'prices' } | { source: 'book'; symbol: string; agg_level: 1 } | { source: 'trades'; symbol: string } | { source: 'candle'; symbol: string; interval: string }
export type StreamStatus = 'idle' | 'connecting' | 'open' | 'reconnecting'
type Listener = (data: unknown) => void

const HEARTBEAT_MS = 30_000
const SILENCE_MS = 45_000
const IDLE_CLOSE_MS = 4_000
const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 15_000] as const

export function streamKey(p: StreamParams): string {
  if (p.source === 'prices') return 'prices'
  if (p.source === 'candle') return `candle:${p.symbol}:${p.interval}`
  return `${p.source}:${p.symbol}`
}

export function routeKey(message: unknown): string | null {
  if (typeof message !== 'object' || message === null) return null
  const { channel, data } = message as { channel?: unknown; data?: unknown }
  if (channel === 'prices') return 'prices'
  if (channel === 'book' || channel === 'candle') {
    if (typeof data !== 'object' || data === null) return null
    const { s, i } = data as { s?: unknown; i?: unknown }
    if (typeof s !== 'string') return null
    return channel === 'book' ? `book:${s}` : typeof i === 'string' ? `candle:${s}:${i}` : null
  }
  if (channel === 'trades') {
    const first = Array.isArray(data) ? (data[0] as { s?: unknown } | undefined) : undefined
    return first && typeof first.s === 'string' ? `trades:${first.s}` : null
  }
  return null
}

class PacificaStream {
  private socket: WebSocket | null = null
  private entries = new Map<string, { params: StreamParams; listeners: Set<Listener> }>()
  private status: StreamStatus = 'idle'
  private statusListeners = new Set<() => void>()
  private attempt = 0
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private lastMessageAt = 0

  getStatus = (): StreamStatus => this.status
  onStatus = (listener: () => void): (() => void) => {
    this.statusListeners.add(listener)
    return () => {
      this.statusListeners.delete(listener)
    }
  }

  subscribe(params: StreamParams, listener: Listener): () => void {
    const key = streamKey(params)
    let entry = this.entries.get(key)
    if (!entry) {
      entry = { params, listeners: new Set() }
      this.entries.set(key, entry)
      this.send({ method: 'subscribe', params })
    }
    entry.listeners.add(listener)
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    this.connect()
    return () => {
      const current = this.entries.get(key)
      if (!current) return
      current.listeners.delete(listener)
      if (current.listeners.size > 0) return
      this.entries.delete(key)
      this.send({ method: 'unsubscribe', params })
      if (this.entries.size === 0 && !this.idleTimer) {
        this.idleTimer = setTimeout(() => {
          this.idleTimer = null
          if (this.entries.size === 0) this.shutdown()
        }, IDLE_CLOSE_MS)
      }
    }
  }

  private setStatus(next: StreamStatus) {
    if (this.status === next) return
    this.status = next
    for (const l of this.statusListeners) l()
  }

  private send(message: unknown) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message))
  }

  private connect() {
    if (typeof WebSocket === 'undefined' || this.socket || this.reconnectTimer) return
    this.setStatus(this.attempt === 0 ? 'connecting' : 'reconnecting')
    let socket: WebSocket
    try {
      socket = new WebSocket(VENUES.pacifica.wsUrl)
    } catch {
      this.scheduleReconnect()
      return
    }
    this.socket = socket
    socket.onopen = () => {
      if (this.socket !== socket) return
      this.attempt = 0
      this.lastMessageAt = Date.now()
      this.setStatus('open')
      for (const entry of this.entries.values()) this.send({ method: 'subscribe', params: entry.params })
      this.heartbeat = setInterval(() => {
        if (Date.now() - this.lastMessageAt > SILENCE_MS) {
          socket.close()
          return
        }
        this.send({ method: 'ping' })
      }, HEARTBEAT_MS)
    }
    socket.onmessage = (event) => {
      if (this.socket !== socket || typeof event.data !== 'string') return
      this.lastMessageAt = Date.now()
      let message: unknown
      try {
        message = JSON.parse(event.data)
      } catch {
        return
      }
      const key = routeKey(message)
      if (!key) return
      const entry = this.entries.get(key)
      if (!entry) return
      const data = (message as { data: unknown }).data
      for (const l of entry.listeners) l(data)
    }
    socket.onclose = () => {
      if (this.socket !== socket) return
      this.cleanupSocket()
      if (this.entries.size > 0) this.scheduleReconnect()
      else this.setStatus('idle')
    }
    socket.onerror = () => {
      socket.close()
    }
  }

  private cleanupSocket() {
    if (this.heartbeat) clearInterval(this.heartbeat)
    this.heartbeat = null
    this.socket = null
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return
    const delay = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)] as number
    this.attempt += 1
    this.setStatus('reconnecting')
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, delay)
  }

  private shutdown() {
    const socket = this.socket
    this.cleanupSocket()
    socket?.close()
    this.attempt = 0
    this.setStatus('idle')
  }
}

export const pacificaStream = new PacificaStream()

/** Shape of one row in the `prices` channel. */
export interface StreamPrice {
  symbol: string
  mark: string
  mid?: string | null
  oracle: string
  funding: string
  next_funding?: string | null
  open_interest: string
  volume_24h: string
  yesterday_price: string
  timestamp: number
}
