'use client'

import { useEffect, useState } from 'react'

import { pacificaClient, toBook, toCandle, toTrades, VenueError, type BookLevel, type Candle, type Trade } from '@/lib/market-data/pacifica/client'
import { pacificaStream } from '@/lib/market-data/pacifica/stream'
import { candleSchema, type KlineInterval } from '@/lib/market-data/pacifica/types'

/**
 * Per-market feeds. Each hook keeps its state keyed by the market it was read for; when the key changes the
 * state resets during render (the "adjusting state on a prop change" pattern), and the effect only
 * subscribes, setting state from the venue's callbacks.
 */
interface CandleState {
  key: string
  candles: Candle[]
  error: string | null
  loading: boolean
}

/** Candles for one market: a REST history then live updates from the candle channel. */
export function useCandles(symbol: string | null, interval: KlineInterval, bars = 240) {
  const key = symbol ? `${symbol}:${interval}:${bars}` : ''
  const [state, setState] = useState<CandleState>({ key, candles: [], error: null, loading: !!symbol })
  if (state.key !== key) setState({ key, candles: [], error: null, loading: !!symbol })
  useEffect(() => {
    if (!symbol) return
    const controller = new AbortController()
    let cancelled = false
    const guard = (next: (s: CandleState) => CandleState) => setState((s) => (s.key === key ? next(s) : s))
    pacificaClient
      .candles(symbol, interval, bars, controller.signal)
      .then((rows) => {
        if (cancelled) return
        const sorted = rows.map(toCandle).sort((a, b) => a.time - b.time)
        guard((s) => ({ ...s, candles: mergeHistory(sorted, s.candles), loading: false }))
      })
      .catch((e: unknown) => {
        if (cancelled || (e instanceof DOMException && e.name === 'AbortError')) return
        guard((s) => ({ ...s, error: e instanceof VenueError ? e.message : 'Candles could not be read.', loading: false }))
      })
    const off = pacificaStream.subscribe({ source: 'candle', symbol, interval }, (data) => {
      const parsed = candleSchema.safeParse(data)
      if (!parsed.success) return
      const c = toCandle(parsed.data)
      guard((s) => {
        const prev = s.candles
        const last = prev[prev.length - 1]
        if (!last) return { ...s, candles: [c] }
        if (last.time === c.time) return { ...s, candles: [...prev.slice(0, -1), c] }
        if (c.time > last.time) return { ...s, candles: [...prev.slice(-(bars + 50)), c] }
        return s
      })
    })
    return () => {
      cancelled = true
      controller.abort()
      off()
    }
  }, [symbol, interval, bars, key])
  return { candles: state.candles, error: state.error, loading: state.loading }
}

/** Keeps stream candles that arrived before the REST history landed. */
function mergeHistory(history: Candle[], live: Candle[]): Candle[] {
  if (live.length === 0) return history
  const lastHistory = history[history.length - 1]?.time ?? 0
  return [...history, ...live.filter((c) => c.time > lastHistory)]
}

interface BookState {
  key: string
  book: { bids: BookLevel[]; asks: BookLevel[] } | null
  error: string | null
}

export function useBook(symbol: string | null) {
  const key = symbol ?? ''
  const [state, setState] = useState<BookState>({ key, book: null, error: null })
  if (state.key !== key) setState({ key, book: null, error: null })
  useEffect(() => {
    if (!symbol) return
    const controller = new AbortController()
    const guard = (next: (s: BookState) => BookState) => setState((s) => (s.key === key ? next(s) : s))
    pacificaClient
      .book(symbol, controller.signal)
      .then((raw) => guard((s) => ({ ...s, book: toBook(raw), error: null })))
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return
        guard((s) => ({ ...s, error: e instanceof VenueError ? e.message : 'Book could not be read.' }))
      })
    const off = pacificaStream.subscribe({ source: 'book', symbol, agg_level: 1 }, (data) => {
      const d = data as { l?: unknown }
      if (!d || !Array.isArray(d.l) || d.l.length !== 2) return
      const [rawBids, rawAsks] = d.l as [{ p: string; a: string; n?: number }[], { p: string; a: string; n?: number }[]]
      const side = (levels: { p: string; a: string; n?: number }[]) => {
        let total = 0
        return levels.slice(0, 12).map((l) => {
          total += Number(l.a)
          return { price: Number(l.p), size: Number(l.a), orders: l.n ?? 0, total }
        })
      }
      guard((s) => ({ ...s, book: { bids: side(rawBids), asks: side(rawAsks) }, error: null }))
    })
    return () => {
      controller.abort()
      off()
    }
  }, [symbol, key])
  return { book: state.book, error: state.error }
}

interface TradeState {
  key: string
  trades: Trade[]
}

export function useTrades(symbol: string | null) {
  const key = symbol ?? ''
  const [state, setState] = useState<TradeState>({ key, trades: [] })
  if (state.key !== key) setState({ key, trades: [] })
  useEffect(() => {
    if (!symbol) return
    const controller = new AbortController()
    const guard = (next: (s: TradeState) => TradeState) => setState((s) => (s.key === key ? next(s) : s))
    pacificaClient
      .trades(symbol, controller.signal)
      .then((rows) => guard((s) => ({ ...s, trades: [...toTrades(rows), ...s.trades].slice(0, 40) })))
      .catch(() => {})
    const off = pacificaStream.subscribe({ source: 'trades', symbol }, (data) => {
      if (!Array.isArray(data)) return
      const rows = (data as { h: number; a: string; p: string; d: string; t: number }[]).map((r) => ({ id: String(r.h), price: Number(r.p), size: Number(r.a), buy: r.d === 'open_long' || r.d === 'close_short', at: r.t }))
      guard((s) => ({ ...s, trades: [...rows.reverse(), ...s.trades].slice(0, 40) }))
    })
    return () => {
      controller.abort()
      off()
    }
  }, [symbol, key])
  return state.trades
}
