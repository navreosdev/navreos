'use client'

import { useEffect, useSyncExternalStore } from 'react'

import { pacificaStream, type StreamPrice } from '@/lib/market-data/pacifica/stream'
import type { PerpMarket } from '@/lib/market-data/types'
import { createStore } from '@/lib/store'
import { syslog } from '@/lib/syslog'

/**
 * Perpetual markets: the server's cached list (specs, funding, OI, volume) patched live by the venue's price
 * stream, so marks move every few seconds without polling.
 */
interface PerpsState {
  markets: PerpMarket[]
  at: number
  state: 'live' | 'stale' | 'sample' | 'off' | 'loading'
  note: string | null
  streamStatus: 'idle' | 'connecting' | 'open' | 'reconnecting'
  lastTickAt: number
}

const store = createStore<PerpsState>({ markets: [], at: 0, state: 'loading', note: null, streamStatus: 'idle', lastTickAt: 0 })
let mounted = 0
let timer: ReturnType<typeof setInterval> | null = null
let unsubscribe: (() => void) | null = null
let offStatus: (() => void) | null = null

async function load() {
  try {
    const r = await fetch('/api/perps', { cache: 'no-store' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const j = (await r.json()) as { markets: PerpMarket[]; at: number; state: PerpsState['state']; note: string | null }
    const first = store.get().markets.length === 0
    store.set((s) => ({ ...s, markets: mergeLive(j.markets, s.markets), at: j.at, state: j.state, note: j.note }))
    if (first) syslog('venue', `venue list ${j.state}: ${j.markets.length} perpetual markets`)
  } catch (e) {
    const text = e instanceof Error ? e.message : 'unavailable'
    store.set((s) => ({ ...s, state: s.markets.length ? 'stale' : 'off', note: text }))
    syslog('venue', `venue list read failed: ${text}`)
  }
}

/** Keeps newer stream marks when the REST list is older than the last tick. */
function mergeLive(fresh: PerpMarket[], current: PerpMarket[]): PerpMarket[] {
  const byId = new Map(current.map((m) => [m.symbol, m]))
  return fresh.map((m) => {
    const c = byId.get(m.symbol)
    return c && c.timestamp > m.timestamp ? { ...m, mark: c.mark, mid: c.mid, oracle: c.oracle, funding: c.funding, nextFunding: c.nextFunding, openInterest: c.openInterest, openInterestUsd: c.openInterestUsd, volume24h: c.volume24h, change24h: c.change24h, timestamp: c.timestamp } : m
  })
}

function applyPrices(data: unknown) {
  if (!Array.isArray(data)) return
  const rows = data as StreamPrice[]
  const byId = new Map(rows.filter((r) => r && typeof r.symbol === 'string').map((r) => [r.symbol, r]))
  store.set((s) => ({
    ...s,
    lastTickAt: Date.now(),
    markets: s.markets.map((m) => {
      const r = byId.get(m.symbol)
      if (!r) return m
      const mark = Number(r.mark)
      const yesterday = Number(r.yesterday_price)
      const oi = Number(r.open_interest)
      return { ...m, mark, mid: r.mid ? Number(r.mid) : null, oracle: Number(r.oracle), funding: Number(r.funding), nextFunding: r.next_funding ? Number(r.next_funding) : null, openInterest: oi, openInterestUsd: oi * mark, volume24h: Number(r.volume_24h), yesterdayPrice: yesterday, change24h: yesterday > 0 ? ((mark - yesterday) / yesterday) * 100 : m.change24h, timestamp: r.timestamp }
    }),
  }))
}

const serverState: PerpsState = { markets: [], at: 0, state: 'loading', note: null, streamStatus: 'idle', lastTickAt: 0 }

export function usePerps() {
  const state = useSyncExternalStore(store.subscribe, store.get, () => serverState)
  useEffect(() => {
    mounted += 1
    if (mounted === 1) {
      void load()
      timer = setInterval(() => void load(), 20_000)
      unsubscribe = pacificaStream.subscribe({ source: 'prices' }, applyPrices)
      offStatus = pacificaStream.onStatus(() => {
        const status = pacificaStream.getStatus()
        store.set((s) => ({ ...s, streamStatus: status }))
        syslog('venue', `price stream ${status}`)
      })
    }
    return () => {
      mounted -= 1
      if (mounted === 0) {
        if (timer) clearInterval(timer)
        timer = null
        unsubscribe?.()
        unsubscribe = null
        offStatus?.()
        offStatus = null
      }
    }
  }, [])
  return state
}

export function usePerp(symbol: string | null): PerpMarket | null {
  const { markets } = usePerps()
  return symbol ? (markets.find((m) => m.symbol === symbol) ?? null) : null
}
