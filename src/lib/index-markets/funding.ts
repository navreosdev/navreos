import type { PerpMarket } from '@/lib/market-data/types'

import type { FundingRecord } from './types'

/**
 * FUNDING METHODOLOGY of an index perpetual. This paper market has no order book of its own, so it measures no
 * premium; its hourly rate is the basket-weighted venue funding of the constituents that have a Pacifica
 * perpetual market (their real, published hourly rates), with the share of weight that contributes printed as
 * coverage. Constituents without a venue market contribute nothing. The rate is capped per interval. Nothing
 * here is estimated from a model; when no constituent has a venue market there is no rate.
 */
export interface BasketFunding {
  /** Hourly rate as a fraction; positive = longs pay shorts. */
  rate: number
  /** Share of index weight with a venue market. */
  coverage: number
  legs: { id: string; symbol: string; weight: number; rate: number }[]
  capped: boolean
}

export function basketFunding(weights: Record<string, number>, perpOf: Record<string, string | null>, perps: Map<string, PerpMarket>, capPerHour: number): BasketFunding | null {
  const legs: BasketFunding['legs'] = []
  let coverage = 0
  let sum = 0
  for (const [id, w] of Object.entries(weights)) {
    const symbol = perpOf[id]
    const perp = symbol ? perps.get(symbol) : undefined
    if (!perp || !Number.isFinite(perp.funding)) continue
    legs.push({ id, symbol: perp.symbol, weight: w, rate: perp.funding })
    coverage += w
    sum += w * perp.funding
  }
  if (legs.length === 0) return null
  const capped = Math.abs(sum) > capPerHour
  return { rate: capped ? Math.sign(sum) * capPerHour : sum, coverage, legs: legs.sort((a, b) => b.weight - a.weight), capped }
}

/** Funding a position pays (negative) or receives (positive) over one interval at `rate`. */
export function fundingPayment(notional: number, rate: number, side: 'long' | 'short'): number {
  return notional * rate * (side === 'long' ? -1 : 1)
}

export const nextFundingAt = (now: number, intervalHours: number): number => (Math.floor(now / (intervalHours * 3_600_000)) + 1) * intervalHours * 3_600_000

export function toRecord(marketId: string, at: number, f: BasketFunding): FundingRecord {
  return { marketId, at, hour: Math.floor(at / 3_600_000), rate: f.rate, coverage: Math.round(f.coverage * 1e6) / 1e6, legs: f.legs.map((l) => ({ id: l.id, symbol: l.symbol, weight: Math.round(l.weight * 1e6) / 1e6, rate: l.rate })) }
}

/** Mean hourly rate over the stored readings, and the implied annualised figure. */
export function fundingSummary(records: FundingRecord[]): { meanHourly: number | null; annualisedPct: number | null; readings: number } {
  if (records.length === 0) return { meanHourly: null, annualisedPct: null, readings: 0 }
  const mean = records.reduce((s, r) => s + r.rate, 0) / records.length
  return { meanHourly: mean, annualisedPct: mean * 24 * 365 * 100, readings: records.length }
}
