import { describe, expect, it } from 'vitest'

import { liquidationPrice, placeOrder, initialPaperState, tick, validate, type Marks } from '@/lib/execution/paper'
import { aggregate, applySample, bucketStart, fromPoints, mergeCandles, mergeRings, pack, stats24h, unpack } from '@/lib/index-markets/candles'
import { INDEX_DEFINITIONS, INDEX_BY_PERP } from '@/lib/index-markets/definitions'
import { backfill, compositionAt, dailyRows, driftedWeights, maxDrift, nextDue, rebalance, unitsFor, valueOf, valueSeries, dailySeries, DAY_MS } from '@/lib/index-markets/engine'
import { basketFunding, fundingPayment } from '@/lib/index-markets/funding'
import { indexFreshness, quoteConstituents, venuePrice } from '@/lib/index-markets/quotes'
import { concentration, positionRisk } from '@/lib/index-markets/risk'
import { applyCaps, computeWeights, normalise, settle, sumOf } from '@/lib/index-markets/weights'
import { definitionSchema, type Composition, type IndexMarketDefinition } from '@/lib/index-markets/types'
import type { AssetMarket, PerpMarket } from '@/lib/market-data/types'

const T0 = Date.UTC(2026, 0, 5) // Monday 2026-01-05 00:00 UTC

function def(over: Partial<IndexMarketDefinition['methodology']> = {}): IndexMarketDefinition {
  return definitionSchema.parse({
    id: 'test-index',
    symbol: 'TEST',
    name: 'TEST INDEX',
    narrativeId: 'test',
    category: 'AI',
    description: 'A test index of three assets for the engine tests.',
    methodology: { version: 1, effectiveFrom: '2026-01-05', baseValue: 1000, weighting: 'equal', constituents: ['a', 'b', 'c'], minWeight: 0.02, maxWeight: 0.6, minLiquidityUsd: 0, rebalance: { schedule: 'weekly', thresholdPct: null }, note: 'test', ...over },
    perp: { symbol: 'TEST-PERP', maxLeverage: 10, maintenanceMargin: 0.05, tickSize: 0.01, lotSize: 0.001, minNotional: 10, maxOrderNotional: 100_000, maxPositionNotional: 500_000, takerFee: 0.0006, makerFee: 0.0002, fundingIntervalHours: 1, fundingCapPerInterval: 0.001 },
    status: 'active',
  })
}

const asset = (id: string, over: Partial<AssetMarket> = {}): AssetMarket => ({ id, symbol: id.toUpperCase(), name: id, image: null, price: 10, marketCap: 1e9, marketCapRank: 1, volume24h: 1e7, change1h: 0, change24h: 0, change7d: 0, change30d: 0, sparkline7d: [], high24h: null, low24h: null, ath: null, athChangePct: null, lastUpdated: new Date(T0).toISOString(), ...over })
const perp = (symbol: string, over: Partial<PerpMarket> = {}): PerpMarket => ({ symbol, base: symbol, tickSize: 0.01, lotSize: 0.1, maxLeverage: 20, isolatedOnly: true, minNotional: 10, maxNotional: 1e6, listedAt: 0, mark: 10, mid: null, oracle: 10, funding: 0.0001, nextFunding: null, openInterest: 1000, openInterestUsd: 10_000, volume24h: 1e6, yesterdayPrice: 10, change24h: 0, timestamp: T0, ...over })

describe('weighting', () => {
  it('normalises raw weights to exactly 100% and settles the rounding residual', () => {
    const w = settle(normalise({ a: 1, b: 1, c: 1 }))
    expect(sumOf(w)).toBeCloseTo(1, 12)
    expect(w.a).toBeCloseTo(1 / 3, 7)
  })

  it('caps the largest weight and redistributes the excess in proportion', () => {
    const { weights, notes } = applyCaps({ a: 0.7, b: 0.2, c: 0.1 }, 0, 0.5)
    expect(weights.a).toBeCloseTo(0.5, 8)
    expect(weights.b).toBeCloseTo((0.2 / 0.3) * 0.5, 6)
    expect(weights.c).toBeCloseTo((0.1 / 0.3) * 0.5, 6)
    expect(sumOf(weights)).toBeCloseTo(1, 8)
    expect(notes[0]).toMatch(/capped/)
  })

  it('lifts a weight to the minimum and widens an impossible cap', () => {
    const lifted = applyCaps({ a: 0.98, b: 0.01, c: 0.01 }, 0.05, 1)
    expect(lifted.weights.b).toBeCloseTo(0.05, 8)
    expect(lifted.weights.c).toBeCloseTo(0.05, 8)
    expect(sumOf(lifted.weights)).toBeCloseTo(1, 8)
    const widened = applyCaps({ a: 1, b: 1 }, 0, 0.3)
    expect(widened.weights.a).toBeCloseTo(0.5, 8)
    expect(widened.notes[0]).toMatch(/raised/)
  })

  it('weights by cap or volume, excludes with reasons, and applies the liquidity floor', () => {
    const inputs = [
      { id: 'a', price: 1, marketCap: 300, volume24h: 50 },
      { id: 'b', price: 1, marketCap: 100, volume24h: 10 },
      { id: 'c', price: null, marketCap: 100, volume24h: 10 },
      { id: 'd', price: 1, marketCap: 100, volume24h: 1 },
    ]
    const cap = computeWeights(inputs, { weighting: 'cap', minWeight: 0, maxWeight: 1, minLiquidityUsd: 5 })
    expect(cap.weights).toEqual({ a: 0.75, b: 0.25 })
    expect(cap.excluded.map((e) => e.id)).toEqual(['c', 'd'])
    expect(cap.excluded[1]!.reason).toMatch(/below/)
    const vol = computeWeights(inputs, { weighting: 'volume', minWeight: 0, maxWeight: 1, minLiquidityUsd: 0 })
    expect(vol.weights.a).toBeCloseTo(50 / 61, 6)
    const custom = computeWeights(inputs.slice(0, 2), { weighting: 'custom', customWeights: { a: 30, b: 10 }, minWeight: 0, maxWeight: 1, minLiquidityUsd: 0 })
    expect(custom.weights).toEqual({ a: 0.75, b: 0.25 })
    expect(computeWeights(inputs.slice(2), { weighting: 'equal', minWeight: 0, maxWeight: 1, minLiquidityUsd: 0 }).weights).toEqual({})
  })
})

describe('index engine', () => {
  const d = def()
  const prices = { a: 10, b: 20, c: 40 }
  const caps = { a: 1e9, b: 1e9, c: 1e9 }
  const vols = { a: 1e7, b: 1e7, c: 1e7 }

  it('sets units so the index starts at its base value and each asset holds its weight', () => {
    const r = rebalance({ def: d, prev: null, at: T0, prices, marketCaps: caps, volumes: vols, reason: 'inception', kind: 'live', dueAt: null })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(valueOf(r.composition.units, prices).value).toBeCloseTo(1000, 6)
    expect(r.composition.units.a).toBeCloseTo((1000 / 3) / 10, 4) // weights are published at 8 decimals
    expect(driftedWeights(r.composition.units, prices).b).toBeCloseTo(1 / 3, 7)
    expect(r.event.details.some((x) => /units_i = value/.test(x))).toBe(true)
  })

  it('chain-links weighted returns: Index Value = previous × (1 + Σ weight × return)', () => {
    const units = unitsFor({ a: 0.5, b: 0.5 }, { a: 10, b: 20 }, 1000)
    const next = valueOf(units, { a: 11, b: 19 }).value // a +10%, b −5% → +2.5%
    expect(next).toBeCloseTo(1000 * (1 + 0.5 * 0.1 + 0.5 * -0.05), 8)
  })

  it('a rebalance preserves the index value and resets the drifted weights to target', () => {
    const first = rebalance({ def: d, prev: null, at: T0, prices, marketCaps: caps, volumes: vols, reason: 'inception', kind: 'live', dueAt: null })
    if (!first.ok) throw new Error('inception failed')
    const later = { a: 20, b: 20, c: 40 } // a doubled: drifted a = 0.5
    const drifted = driftedWeights(first.composition.units, later)
    expect(drifted.a).toBeCloseTo(0.5, 7)
    expect(maxDrift(first.composition.weights, drifted).pp).toBeCloseTo(16.67, 1)
    const second = rebalance({ def: d, prev: first.composition, at: T0 + 7 * DAY_MS, prices: later, marketCaps: caps, volumes: vols, reason: 'scheduled:weekly', kind: 'live', dueAt: T0 + 7 * DAY_MS })
    if (!second.ok) throw new Error('rebalance failed')
    expect(second.composition.indexValue).toBeCloseTo(1000 * (1 + 1 / 3), 4)
    expect(second.event.before.a).toBeCloseTo(0.5, 5)
    expect(second.composition.weights.a).toBeCloseTo(1 / 3, 6)
    expect(valueOf(second.composition.units, later).value).toBeCloseTo(second.composition.indexValue, 4)
  })

  it('handles a missing price at a rebalance by excluding the asset and carrying its last price for the valuation', () => {
    const first = rebalance({ def: d, prev: null, at: T0, prices, marketCaps: caps, volumes: vols, reason: 'inception', kind: 'live', dueAt: null })
    if (!first.ok) throw new Error('inception failed')
    const r = rebalance({ def: d, prev: first.composition, at: T0 + DAY_MS, prices: { a: 10, b: 20 }, marketCaps: caps, volumes: vols, reason: 'test', kind: 'live', dueAt: null })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.composition.indexValue).toBeCloseTo(1000, 4)
    expect(Object.keys(r.composition.units).sort()).toEqual(['a', 'b'])
    expect(r.composition.excluded[0]).toEqual({ id: 'c', reason: 'no price' })
    expect(r.event.details.some((x) => /last recorded price/.test(x))).toBe(true)
  })

  it('schedules the next rebalance on UTC boundaries', () => {
    expect(nextDue('daily', T0 + 3600_000)).toBe(T0 + DAY_MS)
    expect(nextDue('weekly', T0)).toBe(T0 + 7 * DAY_MS) // Monday to next Monday
    expect(nextDue('weekly', T0 + 3 * DAY_MS)).toBe(T0 + 7 * DAY_MS)
    expect(nextDue('monthly', T0)).toBe(Date.UTC(2026, 1, 1))
  })

  it('replays recorded compositions and does not change history when later data changes', () => {
    const first = rebalance({ def: d, prev: null, at: T0, prices, marketCaps: caps, volumes: vols, reason: 'inception', kind: 'live', dueAt: null })
    if (!first.ok) throw new Error('inception failed')
    const comps: Composition[] = [first.composition]
    const rows = [1, 2, 3].map((i) => ({ t: T0 + i * DAY_MS, prices: { a: 10 + i, b: 20, c: 40 } }))
    const series = valueSeries(comps, rows)
    expect(series).toHaveLength(3)
    const frozen = JSON.stringify(series)
    // a later rebalance appended to the ledger leaves the earlier points untouched
    const second = rebalance({ def: d, prev: first.composition, at: T0 + 7 * DAY_MS, prices: { a: 13, b: 20, c: 40 }, marketCaps: caps, volumes: vols, reason: 'scheduled:weekly', kind: 'live', dueAt: T0 + 7 * DAY_MS })
    if (!second.ok) throw new Error('rebalance failed')
    comps.push(second.composition)
    expect(JSON.stringify(valueSeries(comps, rows))).toBe(frozen)
    expect(compositionAt(comps, T0 + 8 * DAY_MS)).toBe(second.composition)
    expect(compositionAt(comps, T0 - 1)).toBeNull()
  })

  it('reconstructs the history from daily closes: inception, scheduled rebalances, late joiners', () => {
    const days = (n: number, start: number, price: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ t: (T0 + (start + i) * DAY_MS) / 1000 + 3600, p: price(i) }))
    const history = { a: days(30, 0, (i) => 10 + i * 0.1), b: days(30, 0, () => 20), c: days(20, 10, () => 5) }
    const reference = { a: { marketCap: 1e9, price: 13, volume24h: 1e7 }, b: { marketCap: 1e9, price: 20, volume24h: 1e7 }, c: { marketCap: 1e9, price: 5, volume24h: 1e7 } }
    const r = backfill({ def: d, history, reference, stored: [], until: T0 + 31 * DAY_MS })
    expect(r.compositions.length).toBeGreaterThanOrEqual(4) // inception + weekly rebalances
    const inception = r.compositions[0]!
    expect(inception.effectiveAt).toBe(T0 + DAY_MS) // first day's close
    expect(inception.indexValue).toBe(1000)
    expect(Object.keys(inception.units).sort()).toEqual(['a', 'b']) // c has no close yet
    const withC = r.compositions.find((c) => c.units.c !== undefined)
    expect(withC).toBeDefined()
    expect(withC!.effectiveAt).toBeGreaterThan(T0 + 10 * DAY_MS)
    expect(r.events.every((e) => e.kind === 'backfill')).toBe(true)
    const series = dailySeries(d, r.compositions, history)
    expect(series.length).toBeGreaterThan(20)
    for (let i = 1; i < series.length; i += 1) expect(series[i]!.t).toBeGreaterThan(series[i - 1]!.t)
    // nothing is backfilled over an existing ledger
    expect(backfill({ def: d, history, reference, stored: r.compositions, until: T0 + 31 * DAY_MS }).compositions).toEqual([])
    expect(dailyRows(['a'], history)).toHaveLength(30)
  })
})

describe('candles', () => {
  it('aligns buckets to the epoch and weeks to Monday', () => {
    expect(bucketStart(T0 + 61_000, '1m')).toBe(T0 + 60_000)
    expect(bucketStart(T0 + 5 * 3600_000, '4h')).toBe(T0 + 4 * 3600_000)
    expect(bucketStart(T0 + 3 * DAY_MS, '1w')).toBe(T0)
  })

  it('builds OHLC from marks, updates the open candle and trims the ring', () => {
    let ring = applySample([], '1m', T0, 1000)
    ring = applySample(ring, '1m', T0 + 10_000, 1004)
    ring = applySample(ring, '1m', T0 + 20_000, 998)
    ring = applySample(ring, '1m', T0 + 65_000, 1001)
    expect(ring).toHaveLength(2)
    expect(ring[0]).toMatchObject({ open: 1000, high: 1004, low: 998, close: 998, samples: 3 })
    expect(ring[1]).toMatchObject({ open: 1001, close: 1001, samples: 1 })
    expect(applySample(ring, '1m', T0 - 60_000, 5)).toBe(ring) // older than the open bucket: ignored
    let big: ReturnType<typeof applySample> = []
    for (let i = 0; i < 400; i += 1) big = applySample(big, '1m', T0 + i * 60_000, 1000 + i)
    expect(big).toHaveLength(360)
  })

  it('derives candles from points with open = previous close, aggregates and merges', () => {
    const points = [0, 1, 2, 3].map((i) => ({ t: T0 + i * DAY_MS, value: 1000 + i * 10 }))
    const daily = fromPoints(points, '1d', true)
    expect(daily[1]).toMatchObject({ open: 1000, close: 1010, high: 1010, low: 1000 })
    const weekly = aggregate(daily, '1w')
    expect(weekly).toHaveLength(1)
    expect(weekly[0]).toMatchObject({ open: 1000, close: 1030, high: 1030, low: 1000 })
    const engine = applySample([], '1d', T0 + 2 * DAY_MS + 3600_000, 1025)
    const merged = mergeCandles(engine, daily)
    expect(merged).toHaveLength(4)
    expect(merged[2]!.close).toBe(1025) // the engine's candle wins the bucket
    const rings = mergeRings(engine, daily, 400)
    expect(rings[2]!.high).toBe(1025)
    expect(rings[2]!.low).toBe(1010)
    const packed = daily.map(pack)
    expect(packed.map(unpack)).toEqual(daily)
  })

  it('computes 24h change, high and low from candles and the current mark', () => {
    let ring: ReturnType<typeof applySample> = []
    for (let h = 0; h <= 30; h += 1) ring = applySample(ring, '15m', T0 + h * 3600_000, 1000 + h)
    const s = stats24h(ring, '15m', T0 + 30 * 3600_000, 1030)
    expect(s.valueAgo).toBe(1006)
    expect(s.change24h).toBeCloseTo((1030 / 1006 - 1) * 100, 8)
    expect(s.high24h).toBe(1030)
    expect(s.low24h).toBe(1006)
  })
})

describe('quotes and freshness', () => {
  const ids = ['a', 'b', 'c']
  const perpOf = { a: 'A', b: null, c: 'kC' }

  it('prefers a fresh venue mark, then a CoinGecko price, then a carried price, and reports the missing', () => {
    const assets = new Map([asset('a'), asset('b', { price: 20, lastUpdated: new Date(T0 - 6 * 60_000).toISOString() })].map((a) => [a.id, a]))
    const perps = new Map([perp('A', { mark: 11, timestamp: T0 - 30_000 }), perp('kC', { mark: 5000, timestamp: T0 - 10 * 60_000 })].map((p) => [p.symbol, p]))
    const r = quoteConstituents({ ids, assets, perps, perpOf, carried: { c: { price: 4.9, at: T0 - 30 * 60_000 } }, now: T0, sample: false })
    expect(r.quotes.a).toMatchObject({ price: 11, source: 'pacifica', stale: false })
    expect(r.quotes.b).toMatchObject({ price: 20, source: 'coingecko', stale: true })
    expect(r.quotes.c).toMatchObject({ price: 4.9, source: 'carried', stale: true }) // the venue mark is too old; no CoinGecko row
    expect(r.missing).toEqual([])
    const gone = quoteConstituents({ ids: ['c'], assets, perps, perpOf, carried: { c: { price: 4.9, at: T0 - 2 * 3600_000 } }, now: T0, sample: false })
    expect(gone.missing).toEqual(['c'])
    const daily = new Map([asset('d', { price: 1.06, lastUpdated: new Date(T0 - 15 * 3600_000).toISOString() }), asset('e', { price: 2, lastUpdated: new Date(T0 - 30 * 3600_000).toISOString() })].map((a) => [a.id, a]))
    const slow = quoteConstituents({ ids: ['d', 'e'], assets: daily, perps, perpOf: { d: null, e: null }, carried: {}, now: T0, sample: false })
    expect(slow.quotes.d).toMatchObject({ price: 1.06, source: 'coingecko', stale: true, aged: true }) // priced once a day: used, counted like carried
    expect(slow.missing).toEqual(['e']) // older than a day: refused
    expect(venuePrice('kBONK', 20)).toBe(0.02)
    expect(venuePrice('SOL', 20)).toBe(20)
  })

  it('grades the index by the weight resting on stale, carried or missing prices', () => {
    const q = { a: { id: 'a', price: 1, at: T0, source: 'pacifica' as const, stale: false }, b: { id: 'b', price: 1, at: T0 - 6 * 60_000, source: 'coingecko' as const, stale: true }, c: { id: 'c', price: 1, at: T0 - 30 * 60_000, source: 'carried' as const, stale: true } }
    expect(indexFreshness({ a: q.a }, { a: 1 }, [], false, T0).freshness).toBe('live')
    expect(indexFreshness({ a: q.a, b: q.b }, { a: 0.5, b: 0.5 }, [], false, T0).freshness).toBe('stale')
    expect(indexFreshness({ a: q.a, c: q.c }, { a: 0.85, c: 0.15 }, [], false, T0).freshness).toBe('degraded')
    const aged = { id: 'd', price: 1, at: T0 - 15 * 3600_000, source: 'coingecko' as const, stale: true, aged: true }
    expect(indexFreshness({ a: q.a, d: aged }, { a: 0.95, d: 0.05 }, [], false, T0).freshness).toBe('stale')
    expect(indexFreshness({ a: q.a, d: aged }, { a: 0.6, d: 0.4 }, [], false, T0).freshness).toBe('halted')
    expect(indexFreshness({ a: q.a, c: q.c }, { a: 0.7, c: 0.3 }, [], false, T0).freshness).toBe('halted')
    expect(indexFreshness({ a: q.a }, { a: 0.5, b: 0.5 }, ['b'], false, T0).freshness).toBe('halted')
    const f = indexFreshness({ a: q.a, b: q.b }, { a: 0.5, b: 0.5 }, [], false, T0)
    expect(f.asOf).toBe(T0 - 6 * 60_000)
    expect(indexFreshness({ a: q.a }, { a: 1 }, [], true, T0).freshness).toBe('sample')
  })
})

describe('funding', () => {
  it('weights the venue rates of covered constituents, reports coverage and caps the result', () => {
    const perps = new Map([perp('A', { funding: 0.0002 }), perp('kC', { funding: -0.0001 })].map((p) => [p.symbol, p]))
    const f = basketFunding({ a: 0.5, b: 0.3, c: 0.2 }, { a: 'A', b: null, c: 'kC' }, perps, 0.001)
    expect(f).not.toBeNull()
    expect(f!.rate).toBeCloseTo(0.5 * 0.0002 + 0.2 * -0.0001, 12)
    expect(f!.coverage).toBeCloseTo(0.7, 12)
    expect(f!.legs.map((l) => l.symbol)).toEqual(['A', 'kC'])
    const capped = basketFunding({ a: 1 }, { a: 'A' }, new Map([['A', perp('A', { funding: 0.01 })]]), 0.001)
    expect(capped!.rate).toBe(0.001)
    expect(capped!.capped).toBe(true)
    expect(basketFunding({ b: 1 }, { b: null }, perps, 0.001)).toBeNull()
    expect(fundingPayment(1000, 0.0001, 'long')).toBeCloseTo(-0.1, 10)
    expect(fundingPayment(1000, 0.0001, 'short')).toBeCloseTo(0.1, 10)
  })
})

describe('risk and the paper engine with contract terms', () => {
  const spec = INDEX_BY_PERP['AIAGENTS-PERP']!.perp
  const marks: Marks = { 'AIAGENTS-PERP': { mark: 1000, funding: 0.0001, spec: { maxLeverage: spec.maxLeverage, maintenanceMargin: spec.maintenanceMargin, minNotional: spec.minNotional, maxOrderNotional: spec.maxOrderNotional, maxPositionNotional: spec.maxPositionNotional, takerFee: spec.takerFee, makerFee: spec.makerFee } } }

  it('computes PnL, margin ratio, maintenance and the liquidation estimate', () => {
    const r = positionRisk({ side: 'long', size: 2, entry: 1000, mark: 1050, leverage: 5, margin: 400, mmr: 0.05 })
    expect(r.notional).toBe(2100)
    expect(r.unrealized).toBe(100)
    expect(r.unrealizedPct).toBe(25)
    expect(r.liquidation).toBeCloseTo(1000 * (1 - 0.2 + 0.05), 8)
    expect(r.marginRatio).toBeCloseTo(500 / 2100, 8)
    expect(r.maintenance).toBeCloseTo(105, 8)
    expect(liquidationPrice('short', 1000, 10, 0.05)).toBeCloseTo(1050, 8)
    const c = concentration({ a: 0.5, b: 0.3, c: 0.2 })
    expect(c.hhi).toBeCloseTo(0.38, 8)
    expect(c.largest).toEqual({ id: 'a', weight: 0.5 })
  })

  it('validates orders against the market terms: leverage cap, notional limits, halted markets', () => {
    const s = initialPaperState(T0)
    expect(validate({ symbol: 'AIAGENTS-PERP', side: 'long', type: 'market', size: 0.1, leverage: 11 }, s, marks)).toMatch(/1 to 10/)
    expect(validate({ symbol: 'AIAGENTS-PERP', side: 'long', type: 'market', size: 0.005, leverage: 2 }, s, marks)).toMatch(/Smallest/)
    expect(validate({ symbol: 'AIAGENTS-PERP', side: 'long', type: 'market', size: 200, leverage: 2 }, s, marks)).toMatch(/Largest/)
    expect(validate({ symbol: 'AIAGENTS-PERP', side: 'long', type: 'market', size: 1, leverage: 5 }, s, marks)).toBeNull()
    const halted: Marks = { 'AIAGENTS-PERP': { ...marks['AIAGENTS-PERP']!, halted: true } }
    expect(validate({ symbol: 'AIAGENTS-PERP', side: 'long', type: 'market', size: 1, leverage: 5 }, s, halted)).toMatch(/halted/)
  })

  it('fills with the market fee, records the maintenance rate on the position and liquidates by it', () => {
    const r = placeOrder(initialPaperState(T0), { symbol: 'AIAGENTS-PERP', side: 'long', type: 'market', size: 1, leverage: 10 }, marks, T0)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const px = 1000 * 1.0005
    expect(r.state.balance).toBeCloseTo(10_000 - px / 10 - px * spec.takerFee, 2)
    expect(r.state.positions[0]!.mmr).toBe(spec.maintenanceMargin)
    const liq = liquidationPrice('long', px, 10, spec.maintenanceMargin)
    const safe = tick(r.state, { 'AIAGENTS-PERP': { ...marks['AIAGENTS-PERP']!, mark: liq + 1 } }, T0 + 1000)
    expect(safe.state.positions).toHaveLength(1)
    const gone = tick(r.state, { 'AIAGENTS-PERP': { ...marks['AIAGENTS-PERP']!, mark: liq - 1 } }, T0 + 1000)
    expect(gone.state.positions).toHaveLength(0)
    expect(gone.state.fills[0]!.kind).toBe('liquidation')
  })

  it('enforces the position notional cap across orders', () => {
    const first = placeOrder({ ...initialPaperState(T0), balance: 1e6, contributed: 1e6 }, { symbol: 'AIAGENTS-PERP', side: 'long', type: 'market', size: 90, leverage: 10 }, marks, T0)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    for (let i = 0; i < 4; i += 1) {
      const r = placeOrder(first.state, { symbol: 'AIAGENTS-PERP', side: 'long', type: 'market', size: 90, leverage: 10 }, marks, T0)
      if (r.ok) first.state = r.state
    }
    const over = placeOrder(first.state, { symbol: 'AIAGENTS-PERP', side: 'long', type: 'market', size: 90, leverage: 10 }, marks, T0)
    expect(over).toMatchObject({ ok: false })
    expect((over as { reason: string }).reason).toMatch(/exceed/)
  })
})

describe('definitions', () => {
  it('every index is a valid, distinct, methodology-complete market', () => {
    expect(INDEX_DEFINITIONS).toHaveLength(14)
    expect(new Set(INDEX_DEFINITIONS.map((d) => d.id)).size).toBe(14)
    expect(new Set(INDEX_DEFINITIONS.map((d) => d.perp.symbol)).size).toBe(14)
    for (const d of INDEX_DEFINITIONS) {
      expect(d.perp.maintenanceMargin).toBeLessThan(1 / d.perp.maxLeverage)
      expect(d.methodology.constituents.length).toBe(10)
      if (d.methodology.weighting === 'custom') expect(Object.values(d.methodology.customWeights!).reduce((a, b) => a + b, 0)).toBe(100)
    }
  })

  it('refuses a definition whose rules contradict themselves', () => {
    expect(() => def({ minWeight: 0.5 })).toThrow()
    expect(() => def({ weighting: 'custom', customWeights: { a: 1 } })).toThrow()
  })
})
