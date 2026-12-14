'use client'

import { useCallback, useEffect, useSyncExternalStore } from 'react'

import type { Candle, Interval } from '@/lib/index-markets/types'
import type { IndexCandlesResponse, IndexMarketResponse, IndexMarketsResponse } from '@/lib/index-markets/wire'
import { createStore } from '@/lib/store'
import { syslog } from '@/lib/syslog'

/**
 * Index markets in the browser: one shared list refreshed every fifteen seconds while any panel is mounted
 * (every read also advances the engine on the server), one detail per market, and candles per interval.
 */
interface ListState {
  data: IndexMarketsResponse | null
  error: string | null
  loading: boolean
  fetchedAt: number
}

const list = createStore<ListState>({ data: null, error: null, loading: false, fetchedAt: 0 })
let listInflight: Promise<void> | null = null
let listMounted = 0
let listTimer: ReturnType<typeof setInterval> | null = null
const LIST_MS = 15_000

async function loadList(force = false): Promise<void> {
  const s = list.get()
  if (!force && s.data && Date.now() - s.fetchedAt < LIST_MS - 1000) return
  if (listInflight) return listInflight
  list.set((p) => ({ ...p, loading: true }))
  listInflight = fetch('/api/index-markets', { cache: 'no-store' })
    .then(async (r) => {
      if (!r.ok) throw new Error((await r.json().catch(() => ({ error: `HTTP ${r.status}` }))).error ?? `HTTP ${r.status}`)
      return (await r.json()) as IndexMarketsResponse
    })
    .then((data) => {
      const first = !list.get().data
      list.set({ data, error: null, loading: false, fetchedAt: Date.now() })
      if (first) syslog('data', `index markets ${data.engine.mode === 'sample' ? 'SAMPLE' : 'live'} · ${data.markets.length} baskets · engine ${data.engine.backend}`)
    })
    .catch((e: unknown) => {
      const text = e instanceof Error ? e.message : 'index markets unavailable'
      list.set((p) => ({ ...p, error: text, loading: false }))
      syslog('data', `index markets read failed: ${text}`)
    })
    .finally(() => {
      listInflight = null
    })
  return listInflight
}

const LIST_SERVER: ListState = { data: null, error: null, loading: true, fetchedAt: 0 }

export function useIndexMarkets() {
  const state = useSyncExternalStore(list.subscribe, list.get, () => LIST_SERVER)
  useEffect(() => {
    listMounted += 1
    void loadList()
    if (!listTimer) listTimer = setInterval(() => void loadList(true), LIST_MS)
    return () => {
      listMounted -= 1
      if (listMounted === 0 && listTimer) {
        clearInterval(listTimer)
        listTimer = null
      }
    }
  }, [])
  const refresh = useCallback(() => loadList(true), [])
  return { data: state.data, markets: state.data?.markets ?? [], engine: state.data?.engine ?? null, error: state.error, loading: state.loading && !state.data, refresh, fetchedAt: state.fetchedAt }
}

/* ------------------------------------------------------------------ one market */
interface DetailState {
  id: string
  data: IndexMarketResponse | null
  error: string | null
  loading: boolean
}

const detail = createStore<DetailState>({ id: '', data: null, error: null, loading: false })
let detailTimer: ReturnType<typeof setInterval> | null = null
let detailInflight: Promise<void> | null = null

async function loadDetail(id: string): Promise<void> {
  if (detailInflight) return detailInflight
  detail.set((p) => (p.id === id ? { ...p, loading: true } : { id, data: null, error: null, loading: true }))
  detailInflight = fetch(`/api/index-markets/${encodeURIComponent(id)}`, { cache: 'no-store' })
    .then(async (r) => {
      if (!r.ok) throw new Error((await r.json().catch(() => ({ error: `HTTP ${r.status}` }))).error ?? `HTTP ${r.status}`)
      return (await r.json()) as IndexMarketResponse
    })
    .then((data) => detail.set((p) => (p.id === id ? { id, data, error: null, loading: false } : p)))
    .catch((e: unknown) => detail.set((p) => (p.id === id ? { ...p, error: e instanceof Error ? e.message : 'market unavailable', loading: false } : p)))
    .finally(() => {
      detailInflight = null
    })
  return detailInflight
}

const DETAIL_SERVER: DetailState = { id: '', data: null, error: null, loading: true }

export function useIndexMarket(id: string) {
  const state = useSyncExternalStore(detail.subscribe, detail.get, () => DETAIL_SERVER)
  useEffect(() => {
    void loadDetail(id)
    if (detailTimer) clearInterval(detailTimer)
    detailTimer = setInterval(() => void loadDetail(id), LIST_MS)
    return () => {
      if (detailTimer) clearInterval(detailTimer)
      detailTimer = null
    }
  }, [id])
  const matches = state.id === id
  return { market: matches ? state.data?.market ?? null : null, engine: matches ? state.data?.engine ?? null : null, error: matches ? state.error : null, loading: !matches || (state.loading && !state.data), refresh: () => loadDetail(id) }
}

/* ------------------------------------------------------------------ candles */
interface CandleState {
  key: string
  candles: Candle[]
  note: string
  derivedFrom: string | null
  engineFrom: number | null
  error: string | null
  loading: boolean
}

const candles = createStore<CandleState>({ key: '', candles: [], note: '', derivedFrom: null, engineFrom: null, error: null, loading: false })
let candleTimer: ReturnType<typeof setInterval> | null = null

async function loadCandles(id: string, interval: Interval): Promise<void> {
  const key = `${id}:${interval}`
  candles.set((p) => (p.key === key ? { ...p, loading: true } : { key, candles: [], note: '', derivedFrom: null, engineFrom: null, error: null, loading: true }))
  try {
    const r = await fetch(`/api/index-markets/${encodeURIComponent(id)}/candles?interval=${interval}`, { cache: 'no-store' })
    if (!r.ok) throw new Error((await r.json().catch(() => ({ error: `HTTP ${r.status}` }))).error ?? `HTTP ${r.status}`)
    const j = (await r.json()) as IndexCandlesResponse
    candles.set((p) => (p.key === key ? { key, candles: j.candles, note: j.note, derivedFrom: j.derivedFrom, engineFrom: j.engineFrom, error: null, loading: false } : p))
  } catch (e) {
    candles.set((p) => (p.key === key ? { ...p, error: e instanceof Error ? e.message : 'candles unavailable', loading: false } : p))
  }
}

const CANDLE_SERVER: CandleState = { key: '', candles: [], note: '', derivedFrom: null, engineFrom: null, error: null, loading: true }

export function useIndexCandles(id: string, interval: Interval) {
  const state = useSyncExternalStore(candles.subscribe, candles.get, () => CANDLE_SERVER)
  useEffect(() => {
    void loadCandles(id, interval)
    if (candleTimer) clearInterval(candleTimer)
    candleTimer = setInterval(() => void loadCandles(id, interval), 30_000)
    return () => {
      if (candleTimer) clearInterval(candleTimer)
      candleTimer = null
    }
  }, [id, interval])
  const matches = state.key === `${id}:${interval}`
  return matches ? state : CANDLE_SERVER
}
