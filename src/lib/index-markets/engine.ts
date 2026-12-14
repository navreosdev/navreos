import type { DailyPoint } from '@/lib/market-data/defillama'

import type { Composition, Excluded, IndexMarketDefinition, IndexPoint, RebalanceEvent, Schedule } from './types'
import { computeWeights, type WeightInput } from './weights'

/**
 * INDEX CALCULATION ENGINE.
 *
 * An index holds units of its constituents. Value(t) = Σ units_i × price_i(t). At a rebalance the units are
 * reset so that each constituent holds its target weight of the index value at that moment:
 * units_i = value × w_i ÷ price_i. Between rebalances the weights drift with prices, exactly like a held
 * basket, which is the same arithmetic as chaining weighted returns step by step:
 * value_t = value_{t-1} × (1 + Σ w_i(t-1) × r_i(t)) with w the drifted weights. Base value 1,000 at inception.
 *
 * Every function here is pure. Compositions and rebalance events are records: once written they are replayed,
 * never recomputed, so a historical index value does not change when today's data changes.
 */
export const DAY_MS = 86_400_000
export const HOUR_MS = 3_600_000
export const ROUND = 6

export const round = (x: number, digits = ROUND): number => {
  const f = 10 ** digits
  return Math.round(x * f) / f
}

export const dayStart = (ms: number): number => Math.floor(ms / DAY_MS) * DAY_MS
export const dayEnd = (ms: number): number => dayStart(ms) + DAY_MS

/** Units that give each constituent its weight of `value` at these prices. */
export function unitsFor(weights: Record<string, number>, prices: Record<string, number>, value: number): Record<string, number> {
  const units: Record<string, number> = {}
  for (const [id, w] of Object.entries(weights)) {
    const p = prices[id]
    if (!p || p <= 0 || !(w > 0)) continue
    units[id] = (value * w) / p
  }
  return units
}

/** Σ units × price. Ids without a price are reported, not valued. */
export function valueOf(units: Record<string, number>, prices: Record<string, number>): { value: number; missing: string[] } {
  let value = 0
  const missing: string[] = []
  for (const [id, u] of Object.entries(units)) {
    const p = prices[id]
    if (p === undefined || !(p > 0)) {
      missing.push(id)
      continue
    }
    value += u * p
  }
  return { value, missing }
}

/** The weights a basket has drifted to at these prices. */
export function driftedWeights(units: Record<string, number>, prices: Record<string, number>): Record<string, number> {
  const { value } = valueOf(units, prices)
  const out: Record<string, number> = {}
  if (value <= 0) return out
  for (const [id, u] of Object.entries(units)) {
    const p = prices[id]
    if (p && p > 0) out[id] = (u * p) / value
  }
  return out
}

/** Largest absolute drift between target and drifted weights, in percentage points. */
export function maxDrift(target: Record<string, number>, drifted: Record<string, number>): { id: string | null; pp: number } {
  let worst: { id: string | null; pp: number } = { id: null, pp: 0 }
  for (const id of new Set([...Object.keys(target), ...Object.keys(drifted)])) {
    const pp = Math.abs((drifted[id] ?? 0) - (target[id] ?? 0)) * 100
    if (pp > worst.pp) worst = { id, pp }
  }
  return worst
}

/** The first scheduled rebalance time strictly after `afterMs` (00:00 UTC of the next day, Monday or 1st). */
export function nextDue(schedule: Schedule, afterMs: number): number {
  const d = new Date(afterMs)
  if (schedule === 'daily') return dayEnd(afterMs)
  if (schedule === 'weekly') {
    const start = dayStart(afterMs)
    const dow = new Date(start).getUTCDay() // 0 Sunday … 6 Saturday
    const daysToMonday = ((8 - dow) % 7) || 7
    return start + daysToMonday * DAY_MS
  }
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)
}

export const scheduleLabel: Record<Schedule, string> = { daily: 'daily at 00:00 UTC', weekly: 'weekly, Monday 00:00 UTC', monthly: 'monthly, the 1st at 00:00 UTC' }

export interface RebalanceInput {
  def: IndexMarketDefinition
  prev: Composition | null
  at: number
  prices: Record<string, number>
  marketCaps: Record<string, number | null>
  volumes: Record<string, number | null>
  reason: string
  kind: Composition['kind']
  dueAt: number | null
}

export type RebalanceResult = { ok: true; composition: Composition; event: RebalanceEvent } | { ok: false; reason: string }

export const eventId = (marketId: string, version: number, dueAt: number | null, at: number): string => `${marketId}:v${version}:${dueAt !== null ? `due-${dueAt}` : `at-${Math.floor(at / HOUR_MS)}`}`

/** Sets a new composition at `at`: values the previous basket, computes target weights, resets the units. */
export function rebalance(input: RebalanceInput): RebalanceResult {
  const { def, prev, at, prices } = input
  const m = def.methodology
  const details: string[] = []
  let value = m.baseValue
  let before: Record<string, number> = {}
  const carried: Record<string, number> = { ...prices }
  if (prev) {
    const v = valueOf(prev.units, carried)
    for (const id of v.missing) {
      const last = prev.prices[id]
      if (last && last > 0) {
        carried[id] = last
        details.push(`${id}: no current price, valued at its last recorded price ${last}`)
      }
    }
    const valued = valueOf(prev.units, carried)
    if (valued.missing.length) return { ok: false, reason: `no price at all for ${valued.missing.join(', ')}; the basket cannot be valued` }
    value = valued.value
    before = driftedWeights(prev.units, carried)
    details.push(`index value before = Σ units × price = ${round(value, 4)}`)
  } else details.push(`inception: index value set to the base value ${m.baseValue}`)

  const inputs: WeightInput[] = m.constituents.map((id) => ({ id, price: prices[id] ?? null, marketCap: input.marketCaps[id] ?? null, volume24h: input.volumes[id] ?? null }))
  const target = computeWeights(inputs, m)
  details.push(...target.details)
  const ids = Object.keys(target.weights)
  if (ids.length < 2) return { ok: false, reason: `fewer than two eligible constituents (${target.excluded.map((e) => `${e.id}: ${e.reason}`).join('; ')})` }
  const units: Record<string, number> = {}
  const used: Record<string, number> = {}
  for (const id of ids) {
    const p = prices[id] as number
    units[id] = round((value * (target.weights[id] as number)) / p, 10)
    used[id] = p
  }
  details.push(`units_i = value × w_i ÷ price_i; ${ids.map((id) => `${id} ${units[id]}`).join(', ')}`)
  const composition: Composition = { marketId: def.id, version: m.version, effectiveAt: at, units, weights: target.weights, prices: used, indexValue: round(value, 6), reason: input.reason, kind: input.kind, excluded: target.excluded }
  const event: RebalanceEvent = {
    id: eventId(def.id, m.version, input.dueAt, at),
    marketId: def.id,
    version: m.version,
    at,
    dueAt: input.dueAt,
    reason: input.reason,
    kind: input.kind,
    before: roundMap(before),
    after: target.weights,
    prices: used,
    indexValue: round(value, 6),
    details,
    excluded: target.excluded,
  }
  return { ok: true, composition, event }
}

export function roundMap(m: Record<string, number>, digits = ROUND): Record<string, number> {
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, round(v, digits)]))
}

/** The composition in force at `t`: the latest with effectiveAt ≤ t. */
export function compositionAt(compositions: Composition[], t: number): Composition | null {
  let found: Composition | null = null
  for (const c of compositions) {
    if (c.effectiveAt <= t) found = c
    else break
  }
  return found
}

export interface PriceRow {
  t: number
  prices: Record<string, number>
}

/**
 * Values a series of price rows against the compositions in force. A constituent missing from a row keeps its
 * last known price (carried), so a thin provider sample does not print a hole as a crash in the index.
 */
export function valueSeries(compositions: Composition[], rows: PriceRow[]): IndexPoint[] {
  const out: IndexPoint[] = []
  const last: Record<string, number> = {}
  for (const row of rows) {
    const comp = compositionAt(compositions, row.t)
    for (const [id, p] of Object.entries(row.prices)) if (p > 0) last[id] = p
    if (!comp) continue
    const prices: Record<string, number> = {}
    for (const id of Object.keys(comp.units)) {
      const p = row.prices[id] ?? last[id] ?? comp.prices[id]
      if (p && p > 0) prices[id] = p
    }
    const v = valueOf(comp.units, prices)
    if (v.missing.length === Object.keys(comp.units).length) continue
    out.push({ t: row.t, value: round(v.value, 6) })
  }
  return out
}

/** Daily closes of every constituent as rows keyed by UTC day start; a day is present when any constituent has a close. */
export function dailyRows(ids: string[], history: Record<string, DailyPoint[]>): PriceRow[] {
  const byDay = new Map<number, Record<string, number>>()
  for (const id of ids) {
    for (const p of history[id] ?? []) {
      if (!(p.p > 0)) continue
      const day = dayStart(p.t * 1000)
      const row = byDay.get(day) ?? {}
      row[id] = p.p
      byDay.set(day, row)
    }
  }
  return [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([t, prices]) => ({ t, prices }))
}

export interface BackfillInput {
  def: IndexMarketDefinition
  history: Record<string, DailyPoint[]>
  /** Current market cap and price per id: historical caps are approximated as cap_now × price_then ÷ price_now (constant supply). */
  reference: Record<string, { marketCap: number | null; price: number | null; volume24h: number | null }>
  /** Compositions already in the ledger; the backfill never rewrites them and only fills days before the first one or after the last one when nothing is stored. */
  stored: Composition[]
  /** Do not backfill compositions at or after this time (the live engine owns it). */
  until: number
}

export interface BackfillResult {
  compositions: Composition[]
  events: RebalanceEvent[]
  /** Constituents with no daily history at all. */
  missing: string[]
  notes: string[]
}

/**
 * Reconstructs the composition history from daily closes: inception on the first day enough constituents have
 * a close, then scheduled and threshold rebalances at each day's close. Only used when the ledger is empty.
 * Assets without history at inception join at the next rebalance after their first close.
 */
export function backfill(input: BackfillInput): BackfillResult {
  const { def, history } = input
  const m = def.methodology
  const notes: string[] = []
  if (input.stored.length > 0) return { compositions: [], events: [], missing: [], notes: ['ledger already holds compositions; nothing backfilled'] }
  const rows = dailyRows(m.constituents, history).filter((r) => r.t >= Date.parse(`${m.effectiveFrom}T00:00:00Z`) && r.t + DAY_MS <= input.until)
  const missing = m.constituents.filter((id) => !(history[id] && history[id].length > 0))
  if (missing.length) notes.push(`no daily history for ${missing.join(', ')}`)
  const minCount = Math.max(2, Math.ceil(m.constituents.length * 0.6))
  const compositions: Composition[] = []
  const events: RebalanceEvent[] = []
  const last: Record<string, number> = {}
  const approx = (prices: Record<string, number>) => {
    const caps: Record<string, number | null> = {}
    const volumes: Record<string, number | null> = {}
    for (const id of m.constituents) {
      const ref = input.reference[id]
      const p = prices[id]
      caps[id] = ref && ref.marketCap && ref.price && p ? (ref.marketCap * p) / ref.price : null
      volumes[id] = ref?.volume24h ?? null
    }
    return { caps, volumes }
  }
  for (const row of rows) {
    for (const [id, p] of Object.entries(row.prices)) last[id] = p
    const prices: Record<string, number> = {}
    for (const id of m.constituents) if (row.prices[id]) prices[id] = row.prices[id] as number
    const close = row.t + DAY_MS
    const prev = compositions[compositions.length - 1] ?? null
    if (!prev) {
      if (Object.keys(prices).length < minCount) continue
      const { caps, volumes } = approx(prices)
      const r = rebalance({ def, prev: null, at: close, prices, marketCaps: caps, volumes, reason: 'inception', kind: 'backfill', dueAt: close })
      if (!r.ok) {
        notes.push(`inception skipped on ${new Date(row.t).toISOString().slice(0, 10)}: ${r.reason}`)
        continue
      }
      compositions.push(r.composition)
      events.push(r.event)
      notes.push(`inception ${new Date(row.t).toISOString().slice(0, 10)} with ${Object.keys(r.composition.units).length} constituents`)
      continue
    }
    const due = nextDue(m.rebalance.schedule, prev.effectiveAt)
    let reason: string | null = null
    let dueAt: number | null = null
    if (due <= close) {
      reason = `scheduled:${m.rebalance.schedule}`
      dueAt = due
    } else if (m.rebalance.thresholdPct !== null) {
      const carried: Record<string, number> = {}
      for (const id of Object.keys(prev.units)) carried[id] = prices[id] ?? last[id] ?? (prev.prices[id] as number)
      const drift = maxDrift(prev.weights, driftedWeights(prev.units, carried))
      if (drift.pp >= m.rebalance.thresholdPct) reason = `threshold:${drift.id} drifted ${drift.pp.toFixed(1)} pp ≥ ${m.rebalance.thresholdPct} pp`
    }
    if (!reason) continue
    const { caps, volumes } = approx(prices)
    const r = rebalance({ def, prev, at: close, prices, marketCaps: caps, volumes, reason, kind: 'backfill', dueAt })
    if (!r.ok) {
      notes.push(`rebalance skipped on ${new Date(row.t).toISOString().slice(0, 10)}: ${r.reason}`)
      continue
    }
    compositions.push(r.composition)
    events.push(r.event)
  }
  return { compositions, events, missing, notes }
}

/** Index points at each daily close, from the compositions in force. */
export function dailySeries(def: IndexMarketDefinition, compositions: Composition[], history: Record<string, DailyPoint[]>): IndexPoint[] {
  const rows = dailyRows(def.methodology.constituents, history).map((r) => ({ t: r.t + DAY_MS - 1, prices: r.prices }))
  // a daily close row is stamped at the end of its day so the composition set at that close applies from the next day
  return valueSeries(compositions, rows).map((p) => ({ t: p.t + 1 - DAY_MS, value: p.value }))
}

/** What the next rebalance will be, and when: the scheduled time, unless a threshold breach fires first. */
export function nextRebalance(def: IndexMarketDefinition, current: Composition | null, drifted: Record<string, number>): { dueAt: number | null; reason: string; thresholdDrift: { id: string | null; pp: number } | null } {
  if (!current) return { dueAt: null, reason: 'inception pending (no composition yet)', thresholdDrift: null }
  const m = def.methodology
  const dueAt = nextDue(m.rebalance.schedule, current.effectiveAt)
  const drift = m.rebalance.thresholdPct !== null ? maxDrift(current.weights, drifted) : null
  return { dueAt, reason: `scheduled:${m.rebalance.schedule}`, thresholdDrift: drift }
}

export const excludedText = (e: Excluded[]): string => e.map((x) => `${x.id}: ${x.reason}`).join('; ')
