import { liquidationPrice } from '@/lib/execution/paper'
import { logReturns, maxDrawdown, stdev } from '@/lib/narrative-engine/math'

import type { IndexPoint } from './types'

/**
 * RISK METRICS. Index-level: volatility from the value series, drawdown, concentration. Position-level: the
 * figures a trader must see before and after an order. The liquidation estimate is the paper engine's own
 * rule (isolated margin, maintenance margin of the market); a real venue would report its own.
 */
export function annualisedVolatility(points: IndexPoint[], periodsPerYear: number): number | null {
  const r = logReturns(points.map((p) => p.value))
  if (r.length < 5) return null
  return stdev(r) * Math.sqrt(periodsPerYear) * 100
}

export function drawdown(points: IndexPoint[]): number | null {
  return points.length < 2 ? null : maxDrawdown(points.map((p) => p.value))
}

/** Herfindahl–Hirschman concentration of the weights (0–1) and the effective number of constituents. */
export function concentration(weights: Record<string, number>): { hhi: number; effectiveN: number; largest: { id: string; weight: number } | null } {
  let hhi = 0
  let largest: { id: string; weight: number } | null = null
  for (const [id, w] of Object.entries(weights)) {
    hhi += w * w
    if (!largest || w > largest.weight) largest = { id, weight: w }
  }
  return { hhi, effectiveN: hhi > 0 ? 1 / hhi : 0, largest }
}

export interface PositionRiskInput {
  side: 'long' | 'short'
  size: number
  entry: number
  mark: number
  leverage: number
  margin: number
  mmr: number
}

export interface PositionRisk {
  notional: number
  unrealized: number
  unrealizedPct: number
  liquidation: number
  /** (margin + unrealised) ÷ notional: the position is liquidated when it falls to the maintenance rate. */
  marginRatio: number
  maintenance: number
  distanceToLiquidationPct: number
}

export function positionRisk(p: PositionRiskInput): PositionRisk {
  const notional = p.size * p.mark
  const unrealized = (p.mark - p.entry) * p.size * (p.side === 'long' ? 1 : -1)
  const liquidation = liquidationPrice(p.side, p.entry, p.leverage, p.mmr)
  return {
    notional,
    unrealized,
    unrealizedPct: p.margin > 0 ? (unrealized / p.margin) * 100 : 0,
    liquidation,
    marginRatio: notional > 0 ? (p.margin + unrealized) / notional : 0,
    maintenance: notional * p.mmr,
    distanceToLiquidationPct: p.mark > 0 ? ((liquidation - p.mark) / p.mark) * 100 : 0,
  }
}

/** Return of a series between its first and last point, percent. */
export function totalReturnPct(points: IndexPoint[]): number | null {
  const first = points[0]
  const last = points[points.length - 1]
  return first && last && first.value > 0 ? (last.value / first.value - 1) * 100 : null
}

/** Value `periods` points back from the end, percent change to the last. */
export function returnOverPct(points: IndexPoint[], fromT: number): number | null {
  const last = points[points.length - 1]
  if (!last) return null
  let base: IndexPoint | null = null
  for (const p of points) {
    if (p.t <= fromT) base = p
    else break
  }
  return base && base.value > 0 ? (last.value / base.value - 1) * 100 : null
}
