/** Small, dependency-free statistics used by the scoring model. All pure. */

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0
  let s = 0
  for (const x of xs) s += x
  return s / xs.length
}

export function stdev(xs: number[]): number {
  if (xs.length < 2) return 0
  const m = mean(xs)
  let s = 0
  for (const x of xs) s += (x - m) * (x - m)
  return Math.sqrt(s / (xs.length - 1))
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2
}

export function pearson(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length)
  if (n < 3) return null
  const ma = mean(a.slice(0, n))
  const mb = mean(b.slice(0, n))
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < n; i += 1) {
    const x = (a[i] as number) - ma
    const y = (b[i] as number) - mb
    num += x * y
    da += x * x
    db += y * y
  }
  if (da === 0 || db === 0) return null
  return num / Math.sqrt(da * db)
}

/** Log returns of a price series. */
export function logReturns(prices: number[]): number[] {
  const out: number[] = []
  for (let i = 1; i < prices.length; i += 1) {
    const p0 = prices[i - 1] as number
    const p1 = prices[i] as number
    if (p0 > 0 && p1 > 0) out.push(Math.log(p1 / p0))
  }
  return out
}

/** Maps a signed quantity to 0–100 through tanh: 50 at zero, `scale` is the value that reaches about 88. */
export function squash(raw: number, scale: number): number {
  return clamp(50 + 50 * Math.tanh(raw / scale), 0, 100)
}

export const round = (x: number, digits = 1): number => {
  const f = 10 ** digits
  return Math.round(x * f) / f
}

/** Evenly keeps `count` points of a series (first and last included). */
export function downsample(xs: number[], count: number): number[] {
  if (xs.length <= count) return xs.slice()
  const out: number[] = []
  for (let i = 0; i < count; i += 1) out.push(xs[Math.round((i * (xs.length - 1)) / (count - 1))] as number)
  return out
}

/** Maximum drawdown of a value series, as a negative percentage. */
export function maxDrawdown(values: number[]): number {
  let peak = -Infinity
  let worst = 0
  for (const v of values) {
    if (v > peak) peak = v
    if (peak > 0) worst = Math.min(worst, (v / peak - 1) * 100)
  }
  return worst
}
