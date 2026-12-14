'use client'

import type { z } from 'zod'

import { VENUES } from '@/config/site'

import { bookSchema, candleSchema, envelope, KLINE_MS, restTradeSchema, rowsOf, type KlineInterval, type RawBook, type RawCandle, type RestTrade } from './types'

/**
 * Browser-side Pacifica reads for one market at a time (candles, book, recent trades). Pacifica is key-free
 * and CORS-open; its rate limit is per visitor address, which is why these are not proxied through the server.
 */
export class VenueError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'VenueError'
  }
}

async function get<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${VENUES.pacifica.apiUrl}${path}`, { headers: { accept: 'application/json' }, cache: 'no-store', credentials: 'omit', signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new VenueError('Pacifica could not be reached from this browser.', 0)
  }
  const json: unknown = await res.json().catch(() => null)
  const env = envelope.safeParse(json)
  if (res.status === 429) throw new VenueError('Pacifica is rate limiting this connection; readings resume within a minute.', 429)
  if (!res.ok || !env.success || env.data.success === false) throw new VenueError(`Pacifica answered ${res.status}${env.success && env.data.error ? `: ${env.data.error}` : ''}.`, res.status)
  const parsed = schema.safeParse(env.data.data)
  if (!parsed.success) throw new VenueError('Pacifica returned data in an unexpected shape.', 502)
  return parsed.data
}

const symbolParam = (symbol: string) => {
  if (!/^[A-Za-z0-9]{1,16}$/.test(symbol)) throw new VenueError('Unknown market symbol.', 400)
  return encodeURIComponent(symbol)
}

export const pacificaClient = {
  /** `bars` candles ending now. The venue prices a candle call by its span, so keep bars modest (≤ 300). */
  candles: (symbol: string, interval: KlineInterval, bars: number, signal?: AbortSignal) => get(`/kline?symbol=${symbolParam(symbol)}&interval=${interval}&start_time=${Date.now() - bars * KLINE_MS[interval]}`, rowsOf(candleSchema), signal) as Promise<RawCandle[]>,
  book: (symbol: string, signal?: AbortSignal) => get(`/book?symbol=${symbolParam(symbol)}`, bookSchema, signal) as Promise<RawBook>,
  trades: (symbol: string, signal?: AbortSignal) => get(`/trades?symbol=${symbolParam(symbol)}`, rowsOf(restTradeSchema), signal) as Promise<RestTrade[]>,
}

export interface Candle {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export const toCandle = (c: RawCandle): Candle => ({ time: Math.floor(c.t / 1000), open: Number(c.o), high: Number(c.h), low: Number(c.l), close: Number(c.c), volume: Number(c.v) })

export interface Trade {
  id: string
  price: number
  size: number
  /** taker bought */
  buy: boolean
  at: number
}

/** REST lists every fill twice (maker and taker rows); the taker row carries the aggressor's side. */
export function toTrades(rows: RestTrade[]): Trade[] {
  return rows
    .filter((r) => r.event_type === 'fulfill_taker')
    .map((r, i) => ({ id: `${r.created_at}-${i}`, price: Number(r.price), size: Number(r.amount), buy: r.side === 'open_long' || r.side === 'close_short', at: r.created_at }))
    .sort((a, b) => b.at - a.at)
}

export interface BookLevel {
  price: number
  size: number
  orders: number
  /** cumulative size from the top of the book */
  total: number
}

export function toBook(raw: RawBook): { bids: BookLevel[]; asks: BookLevel[] } {
  const side = (levels: RawBook['l'][0]) => {
    let total = 0
    return levels.map((l) => {
      total += Number(l.a)
      return { price: Number(l.p), size: Number(l.a), orders: l.n ?? 0, total }
    })
  }
  return { bids: side(raw.l[0]), asks: side(raw.l[1]) }
}
