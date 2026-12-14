import { INTERVAL_MS, RING_SIZE, type Candle, type IndexPoint, type Interval, type PackedCandle } from './types'

/**
 * OHLC aggregation. The engine records one mark per minute while it runs; each mark updates the open bucket
 * of every interval. Longer history is derived from provider closes (one sample per bucket). Weeks start on
 * Monday 00:00 UTC; every other interval is aligned to the Unix epoch.
 */
const MONDAY_OFFSET = 4 * 86_400_000 // 1970-01-05 was a Monday

export function bucketStart(ms: number, interval: Interval): number {
  const size = INTERVAL_MS[interval]
  if (interval === '1w') return Math.floor((ms - MONDAY_OFFSET) / size) * size + MONDAY_OFFSET
  return Math.floor(ms / size) * size
}

const r4 = (x: number) => Math.round(x * 10_000) / 10_000

/** Applies one mark to a ring: updates the open candle or opens a new one; trims to the ring size. */
export function applySample(ring: Candle[], interval: Interval, t: number, value: number): Candle[] {
  const time = Math.floor(bucketStart(t, interval) / 1000)
  const v = r4(value)
  const last = ring[ring.length - 1]
  if (last && last.time === time) {
    if (t < last.last) return ring
    const updated: Candle = { ...last, high: Math.max(last.high, v), low: Math.min(last.low, v), close: v, samples: last.samples + 1, last: t }
    return [...ring.slice(0, -1), updated]
  }
  if (last && time < last.time) return ring // older than the open bucket: ignored
  const next: Candle = { time, open: v, high: v, low: v, close: v, samples: 1, last: t }
  return trim([...ring, next], RING_SIZE[interval])
}

export function trim(ring: Candle[], size: number): Candle[] {
  return ring.length > size ? ring.slice(ring.length - size) : ring
}

/**
 * Candles from a series of points, one or more per bucket. With `openFromPrevious` a bucket opens at the
 * previous bucket's close, which is how a daily-close series is drawn when no intraday range is known.
 */
export function fromPoints(points: IndexPoint[], interval: Interval, openFromPrevious = false): Candle[] {
  const out: Candle[] = []
  for (const p of [...points].sort((a, b) => a.t - b.t)) {
    const time = Math.floor(bucketStart(p.t, interval) / 1000)
    const v = r4(p.value)
    const last = out[out.length - 1]
    if (last && last.time === time) {
      last.high = Math.max(last.high, v)
      last.low = Math.min(last.low, v)
      last.close = v
      last.samples += 1
      last.last = p.t
      continue
    }
    const open = openFromPrevious && last ? last.close : v
    out.push({ time, open, high: Math.max(open, v), low: Math.min(open, v), close: v, samples: 1, last: p.t })
  }
  return out
}

/** Union by bucket: a candle of `primary` wins over `secondary` for the same time. */
export function mergeCandles(primary: Candle[], secondary: Candle[]): Candle[] {
  const byTime = new Map<number, Candle>()
  for (const c of secondary) byTime.set(c.time, c)
  for (const c of primary) byTime.set(c.time, c)
  return [...byTime.values()].sort((a, b) => a.time - b.time)
}

/** Merges two rings of the same interval written by different engine instances: widest range, latest close. */
export function mergeRings(a: Candle[], b: Candle[], size: number): Candle[] {
  const byTime = new Map<number, Candle>()
  for (const c of [...a, ...b]) {
    const cur = byTime.get(c.time)
    if (!cur) {
      byTime.set(c.time, c)
      continue
    }
    const later = c.last >= cur.last ? c : cur
    const earlier = later === c ? cur : c
    byTime.set(c.time, { time: c.time, open: earlier.open, high: Math.max(cur.high, c.high), low: Math.min(cur.low, c.low), close: later.close, samples: cur.samples + c.samples, last: later.last })
  }
  return trim([...byTime.values()].sort((x, y) => x.time - y.time), size)
}

/** Rolls candles of a finer interval into a coarser one. */
export function aggregate(candles: Candle[], to: Interval): Candle[] {
  const out: Candle[] = []
  for (const c of candles) {
    const time = Math.floor(bucketStart(c.time * 1000, to) / 1000)
    const last = out[out.length - 1]
    if (last && last.time === time) {
      last.high = Math.max(last.high, c.high)
      last.low = Math.min(last.low, c.low)
      last.close = c.close
      last.samples += c.samples
      last.last = Math.max(last.last, c.last)
      continue
    }
    out.push({ ...c, time })
  }
  return out
}

/** Index value at (or just before) `t` from candles: the close of the bucket containing t, else the nearest earlier close. */
export function closeAt(candles: Candle[], t: number, interval: Interval): number | null {
  const bucket = Math.floor(bucketStart(t, interval) / 1000)
  let best: Candle | null = null
  for (const c of candles) {
    if (c.time <= bucket) best = c
    else break
  }
  return best ? best.close : null
}

export interface Stats24h {
  change24h: number | null
  high24h: number | null
  low24h: number | null
  valueAgo: number | null
}

/** 24-hour statistics from candles plus the current mark. */
export function stats24h(candles: Candle[], interval: Interval, now: number, mark: number | null): Stats24h {
  const from = now - 86_400_000
  const ago = closeAt(candles, from, interval)
  const fromBucket = Math.floor(bucketStart(from, interval) / 1000)
  const window = candles.filter((c) => c.time >= fromBucket)
  let high = mark ?? -Infinity
  let low = mark ?? Infinity
  for (const c of window) {
    high = Math.max(high, c.high)
    low = Math.min(low, c.low)
  }
  if (!Number.isFinite(high) || !Number.isFinite(low)) return { change24h: null, high24h: null, low24h: null, valueAgo: ago }
  return { change24h: ago && mark ? (mark / ago - 1) * 100 : null, high24h: high, low24h: low, valueAgo: ago }
}

export const pack = (c: Candle): PackedCandle => [c.time, c.open, c.high, c.low, c.close, c.samples, c.last]
export const unpack = (p: PackedCandle): Candle => ({ time: p[0], open: p[1], high: p[2], low: p[3], close: p[4], samples: p[5], last: p[6] })

/** Evenly keeps `count` closes of a candle list, for sparklines. */
export function sparkOf(candles: Candle[], count = 24): number[] {
  if (candles.length <= count) return candles.map((c) => c.close)
  const out: number[] = []
  for (let i = 0; i < count; i += 1) out.push((candles[Math.round((i * (candles.length - 1)) / (count - 1))] as Candle).close)
  return out
}
