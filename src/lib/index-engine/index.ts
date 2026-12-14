import type { DailyPoint } from '@/lib/market-data/defillama'
import { logReturns, maxDrawdown, mean, round, stdev } from '@/lib/narrative-engine/math'

/**
 * Index Forge: thematic baskets valued from their constituents' prices.
 *
 * An index starts at `baseValue` on the first day of the history window: each constituent gets baseValue ×
 * weight of value, i.e. units = baseValue × weight ÷ price(day 0). The index value on any later day is
 * Σ units × price. Rebalancing resets the units to the target weights at the index value of that day.
 * Everything here is analytical: a custom index is a calculation, not an instrument anyone can trade.
 */
export type Weighting = 'equal' | 'cap' | 'custom'
export type Rebalance = 'none' | 'weekly' | 'monthly' | 'drift'

export interface Constituent {
  id: string
  symbol: string
  name: string
  /** Target weight, 0–1. */
  weight: number
  /** Market cap at the time the basket was built (for cap weighting). */
  marketCap: number
}

export interface IndexDefinition {
  id: string
  name: string
  narrativeId: string | null
  narrativeName: string | null
  constituents: Constituent[]
  weighting: Weighting
  rebalance: Rebalance
  /** For `drift`: rebalance when any weight is this many percentage points from target. */
  driftPct: number
  baseValue: number
  days: number
  createdAt: number
  updatedAt: number
  /** Constituent prices when the index was saved, for the buy-and-hold value since then. */
  basePrices?: Record<string, number>
}

/** Value since saving: baseValue × Σ weight × price now ÷ price at save (target weights, no rebalancing). */
export function valueSinceSaved(def: IndexDefinition, prices: Record<string, number>): number | null {
  if (!def.basePrices) return null
  const targets = targetWeights(def.constituents, def.weighting)
  let v = 0
  for (const c of targets) {
    const p0 = def.basePrices[c.id]
    const p1 = prices[c.id]
    if (!p0 || !p1 || p0 <= 0) return null
    v += c.weight * (p1 / p0)
  }
  return round(def.baseValue * v, 4)
}

export const MAX_CONSTITUENTS = 12
export const MIN_CONSTITUENTS = 2

export function targetWeights(constituents: Constituent[], weighting: Weighting): Constituent[] {
  if (constituents.length === 0) return []
  if (weighting === 'equal') return constituents.map((c) => ({ ...c, weight: 1 / constituents.length }))
  if (weighting === 'cap') {
    const total = constituents.reduce((s, c) => s + Math.max(0, c.marketCap), 0)
    return total > 0 ? constituents.map((c) => ({ ...c, weight: Math.max(0, c.marketCap) / total })) : targetWeights(constituents, 'equal')
  }
  const total = constituents.reduce((s, c) => s + Math.max(0, c.weight), 0)
  return total > 0 ? constituents.map((c) => ({ ...c, weight: Math.max(0, c.weight) / total })) : targetWeights(constituents, 'equal')
}

export interface IndexPoint {
  /** Unix seconds, start of the UTC day. */
  t: number
  value: number
}

export interface RebalanceEvent {
  t: number
  reason: string
  before: Record<string, number>
  after: Record<string, number>
}

export interface IndexStats {
  totalReturnPct: number
  volatilityPct: number
  maxDrawdownPct: number
  bestDayPct: number
  worstDayPct: number
  days: number
}

export interface IndexSeries {
  points: IndexPoint[]
  rebalances: RebalanceEvent[]
  /** Units of each constituent held at the end. */
  units: Record<string, number>
  /** Drifted weights at the end. */
  weights: Record<string, number>
  stats: IndexStats | null
  /** Constituents without enough history, left out of the calculation. */
  missing: string[]
}

const DAY = 86_400

function dayKey(t: number): number {
  return Math.floor(t / DAY) * DAY
}

/** Aligns daily closes on UTC days common to every constituent. */
export function alignHistory(ids: string[], history: Record<string, DailyPoint[]>): { days: number[]; prices: Record<string, number[]>; missing: string[] } {
  const perId: Record<string, Map<number, number>> = {}
  const missing: string[] = []
  for (const id of ids) {
    const rows = history[id]
    if (!rows || rows.length < 2) {
      missing.push(id)
      continue
    }
    const m = new Map<number, number>()
    for (const r of rows) if (r.p > 0) m.set(dayKey(r.t), r.p)
    perId[id] = m
  }
  const present = Object.keys(perId)
  if (present.length === 0) return { days: [], prices: {}, missing }
  let common: number[] = [...perId[present[0] as string]!.keys()]
  for (const id of present.slice(1)) {
    const keys = perId[id]!
    common = common.filter((k) => keys.has(k))
  }
  const days = common.sort((a, b) => a - b)
  const prices: Record<string, number[]> = {}
  for (const id of present) prices[id] = days.map((d) => perId[id]!.get(d) as number)
  return { days, prices, missing }
}

function isRebalanceDay(rule: Rebalance, dayIndex: number, t: number, lastT: number): boolean {
  if (rule === 'weekly') return t - lastT >= 7 * DAY
  if (rule === 'monthly') {
    const a = new Date(lastT * 1000)
    const b = new Date(t * 1000)
    return b.getUTCMonth() !== a.getUTCMonth() || b.getUTCFullYear() !== a.getUTCFullYear()
  }
  return false
}

export function computeIndexSeries(def: IndexDefinition, history: Record<string, DailyPoint[]>): IndexSeries {
  const targets = targetWeights(def.constituents, def.weighting)
  const ids = targets.map((c) => c.id)
  const aligned = alignHistory(ids, history)
  const usable = targets.filter((c) => !aligned.missing.includes(c.id))
  const renorm = targetWeights(usable, 'custom')
  if (renorm.length === 0 || aligned.days.length < 2) return { points: [], rebalances: [], units: {}, weights: {}, stats: null, missing: aligned.missing }
  const target: Record<string, number> = Object.fromEntries(renorm.map((c) => [c.id, c.weight]))
  const price = (id: string, i: number) => aligned.prices[id]![i] as number
  const setUnits = (value: number, i: number) => Object.fromEntries(renorm.map((c) => [c.id, (value * target[c.id]!) / price(c.id, i)]))
  let units = setUnits(def.baseValue, 0)
  const points: IndexPoint[] = []
  const rebalances: RebalanceEvent[] = []
  let lastRebalanceT = aligned.days[0] as number
  for (let i = 0; i < aligned.days.length; i += 1) {
    const t = aligned.days[i] as number
    const value = renorm.reduce((s, c) => s + units[c.id]! * price(c.id, i), 0)
    const weights = Object.fromEntries(renorm.map((c) => [c.id, (units[c.id]! * price(c.id, i)) / value]))
    let reason: string | null = null
    if (i > 0 && def.rebalance === 'drift') {
      const drift = Math.max(...renorm.map((c) => Math.abs(weights[c.id]! - target[c.id]!) * 100))
      if (drift >= def.driftPct) reason = `drift ${drift.toFixed(1)} pp ≥ ${def.driftPct} pp`
    } else if (i > 0 && isRebalanceDay(def.rebalance, i, t, lastRebalanceT)) reason = def.rebalance
    if (reason) {
      const before = weights
      units = setUnits(value, i)
      lastRebalanceT = t
      rebalances.push({ t, reason, before: mapRound(before), after: mapRound(target) })
    }
    points.push({ t, value: round(value, 4) })
  }
  const last = aligned.days.length - 1
  const endValue = points[last]!.value
  const endWeights = Object.fromEntries(renorm.map((c) => [c.id, (units[c.id]! * price(c.id, last)) / endValue]))
  const values = points.map((p) => p.value)
  const r = logReturns(values)
  const daily = values.slice(1).map((v, i) => (v / (values[i] as number) - 1) * 100)
  const stats: IndexStats = {
    totalReturnPct: round((endValue / def.baseValue - 1) * 100, 2),
    volatilityPct: round(stdev(r) * Math.sqrt(365) * 100, 1),
    maxDrawdownPct: round(maxDrawdown(values), 2),
    bestDayPct: round(daily.length ? Math.max(...daily) : 0, 2),
    worstDayPct: round(daily.length ? Math.min(...daily) : 0, 2),
    days: points.length,
  }
  return { points, rebalances, units, weights: mapRound(endWeights, 4), stats, missing: aligned.missing }
}

function mapRound(m: Record<string, number>, digits = 4): Record<string, number> {
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, round(v, digits)]))
}

/** Index value now: the end-of-history units priced at live prices. */
export function liveIndexValue(series: IndexSeries, prices: Record<string, number>): number | null {
  const ids = Object.keys(series.units)
  if (ids.length === 0) return null
  let value = 0
  for (const id of ids) {
    const p = prices[id]
    if (!p || p <= 0) return null
    value += series.units[id]! * p
  }
  return round(value, 4)
}

export function meanDailyReturn(points: IndexPoint[]): number {
  const values = points.map((p) => p.value)
  return mean(values.slice(1).map((v, i) => (v / (values[i] as number) - 1) * 100))
}

export const newIndexId = (): string => `idx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
