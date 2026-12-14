/** Number formatting shared by the server and the browser. Every function is deterministic (no locale). */

const SMALL_PRICE_DIGITS = 4

export function formatUsd(value: number | null | undefined, digits?: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (digits !== undefined) return `${sign}$${withGroups(abs.toFixed(digits))}`
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`
  if (abs >= 1e3) return `${sign}$${withGroups(abs.toFixed(0))}`
  if (abs >= 1) return `${sign}$${abs.toFixed(2)}`
  if (abs === 0) return '$0.00'
  // Fresh tokens trade below a cent: print the significant digits, never an exponent and never "$0.00".
  return `${sign}$${abs.toPrecision(SMALL_PRICE_DIGITS).replace(/\.?0+$/, '')}`
}

export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  if (abs >= 1000) return withGroups(value.toFixed(2))
  if (abs >= 1) return value.toFixed(abs >= 100 ? 2 : 3)
  if (abs === 0) return '0'
  return value.toPrecision(SMALL_PRICE_DIGITS).replace(/\.?0+$/, '')
}

export function formatCompact(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(digits)}T`
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(digits)}B`
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(digits)}M`
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(digits)}K`
  return `${sign}${abs.toFixed(digits)}`
}

export function formatPct(value: number | null | undefined, digits = 2, signed = true): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const v = Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value // no "-0.00%"
  const sign = signed && v > 0 ? '+' : ''
  return `${sign}${v.toFixed(digits)}%`
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return withGroups(value.toFixed(digits))
}

export function withGroups(text: string): string {
  const [whole = '', frac] = text.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return frac !== undefined ? `${grouped}.${frac}` : grouped
}

export function shortAddress(address: string, head = 4, tail = 4): string {
  return address.length <= head + tail + 1 ? address : `${address.slice(0, head)}…${address.slice(-tail)}`
}

const pad = (n: number) => String(n).padStart(2, '0')

/** HH:MM:SS in UTC. */
export function formatClock(ms: number): string {
  const d = new Date(ms)
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
}

/** YYYY-MM-DD HH:MM UTC. */
export function formatStamp(ms: number | string): string {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
}

export function formatDate(ms: number | string): string {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** "12s", "4m", "3h", "2d" ago. */
export function formatAge(fromMs: number, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - fromMs) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  if (h < 48) return `${h}h`
  return `${Math.round(h / 24)}d`
}

export function formatRate(rate: number | null | undefined, digits = 4): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return '—'
  return `${rate >= 0 ? '+' : ''}${(rate * 100).toFixed(digits)}%`
}

export const toneOf = (value: number | null | undefined): 'up' | 'down' | 'flat' => (value === null || value === undefined || !Number.isFinite(value) || value === 0 ? 'flat' : value > 0 ? 'up' : 'down')
