import { describe, expect, it } from 'vitest'

import { alignHistory, computeIndexSeries, liveIndexValue, targetWeights, valueSinceSaved, type IndexDefinition } from '@/lib/index-engine'

const DAY = 86_400
const base = Date.UTC(2026, 0, 1) / 1000

function days(n: number, price: (i: number) => number) {
  return Array.from({ length: n }, (_, i) => ({ t: base + i * DAY + 3600, p: price(i) }))
}

const history = {
  a: days(70, (i) => 10 * (1 + i * 0.01)), // climbs 1% of base a day
  b: days(70, (i) => 20 * (1 - i * 0.005)), // falls
  c: days(10, () => 1), // too short to share the window
}

function def(over: Partial<IndexDefinition> = {}): IndexDefinition {
  return { id: 'idx', name: 'TEST', narrativeId: null, narrativeName: null, constituents: [{ id: 'a', symbol: 'A', name: 'a', weight: 0.5, marketCap: 1 }, { id: 'b', symbol: 'B', name: 'b', weight: 0.5, marketCap: 3 }], weighting: 'equal', rebalance: 'none', driftPct: 10, baseValue: 100, days: 70, createdAt: 0, updatedAt: 0, ...over }
}

describe('index engine', () => {
  it('weights equal, by cap, or custom and renormalises', () => {
    const c = def().constituents
    expect(targetWeights(c, 'equal').map((x) => x.weight)).toEqual([0.5, 0.5])
    expect(targetWeights(c, 'cap').map((x) => x.weight)).toEqual([0.25, 0.75])
    expect(targetWeights([{ ...c[0]!, weight: 3 }, { ...c[1]!, weight: 1 }], 'custom').map((x) => x.weight)).toEqual([0.75, 0.25])
  })

  it('aligns on common days and reports what is missing', () => {
    const a = alignHistory(['a', 'b', 'zzz'], history)
    expect(a.days.length).toBe(70)
    expect(a.missing).toEqual(['zzz'])
  })

  it('values a buy-and-hold basket from day-0 units', () => {
    const s = computeIndexSeries(def(), history)
    expect(s.points[0]!.value).toBeCloseTo(100, 6)
    // day 69: a = 10 × 1.69, b = 20 × 0.655; units 5 and 2.5 → 84.5 + 32.75
    expect(s.points[69]!.value).toBeCloseTo(84.5 + 32.75, 3)
    expect(s.rebalances.length).toBe(0)
    expect(s.stats!.totalReturnPct).toBeCloseTo(17.25, 2)
    expect(s.stats!.maxDrawdownPct).toBeLessThanOrEqual(0)
    expect(s.weights.a! + s.weights.b!).toBeCloseTo(1, 6)
    expect(s.weights.a!).toBeGreaterThan(0.5)
  })

  it('rebalances monthly back to target weights', () => {
    const s = computeIndexSeries(def({ rebalance: 'monthly' }), history)
    expect(s.rebalances.length).toBe(2) // Feb 1 and Mar 1
    const first = s.rebalances[0]!
    expect(first.before.a).toBeGreaterThan(0.5)
    expect(first.after).toEqual({ a: 0.5, b: 0.5 })
  })

  it('rebalances on drift', () => {
    const s = computeIndexSeries(def({ rebalance: 'drift', driftPct: 5 }), history)
    expect(s.rebalances.length).toBeGreaterThan(1)
    expect(s.rebalances[0]!.reason).toMatch(/drift/)
  })

  it('leaves out a constituent without history and renormalises the rest', () => {
    const s = computeIndexSeries(def({ constituents: [...def().constituents, { id: 'zzz', symbol: 'Z', name: 'z', weight: 0.3, marketCap: 1 }] }), history)
    expect(s.missing).toEqual(['zzz'])
    expect(s.points[0]!.value).toBeCloseTo(100, 6)
  })

  it('prices the end units live and values a saved index since saving', () => {
    const s = computeIndexSeries(def(), history)
    expect(liveIndexValue(s, { a: 10, b: 20 })).toBeCloseTo(100, 6)
    expect(liveIndexValue(s, { a: 10 })).toBeNull()
    const saved = def({ basePrices: { a: 10, b: 20 } })
    expect(valueSinceSaved(saved, { a: 20, b: 20 })).toBeCloseTo(150, 6)
    expect(valueSinceSaved(def(), { a: 20, b: 20 })).toBeNull()
  })
})
