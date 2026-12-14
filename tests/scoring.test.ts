import { describe, expect, it } from 'vitest'

import type { AssetMarket, PerpMarket } from '@/lib/market-data/types'
import { classify } from '@/lib/narrative-engine/classify'
import { correlationMatrix } from '@/lib/narrative-engine/correlation'
import { dailyNarrativeIndex } from '@/lib/narrative-engine/history-index'
import { buildIndex7d, moneyFlowRaw, priorReading, scoreNarratives } from '@/lib/narrative-engine/scoring'
import { DEFAULT_WEIGHTS, type NarrativeDefinition } from '@/lib/narrative-engine/types'
import { appliedWeights, normalizeWeights, parseWeights, serializeWeights } from '@/lib/narrative-engine/weights'

const HOURS = 168

function series(start: number, drift: number, wobble: number): number[] {
  const out: number[] = []
  let p = start
  for (let i = 0; i < HOURS; i += 1) {
    p *= 1 + drift + wobble * Math.sin(i / 5)
    out.push(p)
  }
  return out
}

function asset(id: string, over: Partial<AssetMarket> = {}): AssetMarket {
  return { id, symbol: id.toUpperCase(), name: id, image: null, price: 1, marketCap: 1_000_000, marketCapRank: 1, volume24h: 100_000, change1h: 0, change24h: 1, change7d: 3, change30d: 5, sparkline7d: series(1, 0.0005, 0.002), high24h: null, low24h: null, ath: null, athChangePct: null, lastUpdated: '', ...over }
}

const defs: NarrativeDefinition[] = [
  { id: 'hot', name: 'HOT', description: '', source: { kind: 'curated-list' }, assets: [{ id: 'a', symbol: 'A', name: 'a', perp: 'A' }, { id: 'b', symbol: 'B', name: 'b', perp: null }] },
  { id: 'cold', name: 'COLD', description: '', source: { kind: 'curated-list' }, assets: [{ id: 'c', symbol: 'C', name: 'c', perp: null }, { id: 'd', symbol: 'D', name: 'd', perp: null }] },
]

const markets: AssetMarket[] = [
  asset('a', { change24h: 8, change7d: 20, volume24h: 900_000, sparkline7d: series(1, 0.001, 0.001) }),
  asset('b', { change24h: 6, change7d: 15, volume24h: 700_000, sparkline7d: series(1, 0.001, 0.0012) }),
  asset('c', { change24h: -5, change7d: -12, volume24h: 20_000, sparkline7d: series(1, -0.001, 0.003) }),
  asset('d', { change24h: -4, change7d: -9, volume24h: 30_000, sparkline7d: series(1, -0.0008, 0.004) }),
]

const perps: PerpMarket[] = [
  { symbol: 'A', base: 'A', tickSize: 0.01, lotSize: 1, maxLeverage: 20, isolatedOnly: false, minNotional: 10, maxNotional: 1e6, listedAt: 0, mark: 1, mid: 1, oracle: 1, funding: 0.0001, nextFunding: null, openInterest: 100_000, openInterestUsd: 100_000, volume24h: 500_000, yesterdayPrice: 0.9, change24h: 11, timestamp: 0 },
  { symbol: 'Z', base: 'Z', tickSize: 0.01, lotSize: 1, maxLeverage: 20, isolatedOnly: false, minNotional: 10, maxNotional: 1e6, listedAt: 0, mark: 1, mid: 1, oracle: 1, funding: 0, nextFunding: null, openInterest: 100_000, openInterestUsd: 100_000, volume24h: 100_000, yesterdayPrice: 1, change24h: 0, timestamp: 0 },
]

describe('scoreNarratives', () => {
  const now = Date.UTC(2026, 11, 13, 12)
  const { narratives, universe } = scoreNarratives({ definitions: defs, markets, perps, trending: { coinIds: ['a'], categoryNames: [] }, categories: [], history: {}, now }, DEFAULT_WEIGHTS)

  it('ranks the rising basket above the falling one and keeps scores in range', () => {
    expect(narratives.map((n) => n.id)).toEqual(['hot', 'cold'])
    for (const n of narratives) {
      expect(n.score).toBeGreaterThanOrEqual(0)
      expect(n.score).toBeLessThanOrEqual(100)
    }
    expect(universe.assetCount).toBe(4)
  })

  it('redistributes the weight of a component without data and prints the formula pieces', () => {
    const cold = narratives[1]!
    const activity = cold.components.find((c) => c.key === 'activity')!
    expect(activity.value).toBeNull()
    expect(activity.applied).toBe(0)
    const applied = cold.components.reduce((s, c) => s + c.applied, 0)
    expect(Math.round(applied)).toBe(100)
    const recomputed = cold.components.filter((c) => c.value !== null).reduce((s, c) => s + (c.applied / 100) * (c.value as number), 0)
    expect(Math.abs(recomputed - cold.score)).toBeLessThan(0.11)
  })

  it('scores the venue activity component against the venue median', () => {
    const hot = narratives[0]!
    const activity = hot.components.find((c) => c.key === 'activity')!
    expect(activity.value).not.toBeNull()
    // A turns over 5× its OI against a venue median of 3× → above neutral
    expect(activity.value as number).toBeGreaterThan(50)
  })

  it('counts trending hits into attention', () => {
    const hot = narratives[0]!
    const cold = narratives[1]!
    expect(hot.components.find((c) => c.key === 'attention')!.value).toBeGreaterThan(cold.components.find((c) => c.key === 'attention')!.value as number)
    expect(hot.trendingHits).toEqual(['A'])
  })

  it('uses volume acceleration once a stored reading at least an hour old exists', () => {
    const history = { hot: [{ at: now - 23 * 3_600_000, score: 50, volume24h: 800_000, marketCap: 2_000_000 }] }
    const r = scoreNarratives({ definitions: defs, markets, perps, trending: null, categories: null, history, now }, DEFAULT_WEIGHTS)
    const hot = r.narratives.find((n) => n.id === 'hot')!
    const volume = hot.components.find((c) => c.key === 'volume')!
    expect(volume.note).toMatch(/Acceleration/)
    expect(volume.raw).toBeCloseTo(Math.log2(1_600_000 / 800_000), 5)
    expect(hot.delta).toBeCloseTo(hot.score - 50, 1)
  })

  it('measures capital flow as the 24h change in value locked and skips baskets with none', () => {
    const flows = {
      a: { geckoId: 'a', tvl: 1_100_000, tvlPrior: 1_000_000, protocols: 2, chains: 0, names: ['Proto A'] },
      b: { geckoId: 'b', tvl: 500_000, tvlPrior: 500_000, protocols: 1, chains: 0, names: ['Proto B'] },
    }
    const r = scoreNarratives({ definitions: defs, markets, perps, trending: null, categories: null, history: {}, now, flows }, DEFAULT_WEIGHTS)
    const hot = r.narratives.find((n) => n.id === 'hot')!
    const flow = hot.components.find((c) => c.key === 'flow')!
    expect(flow.raw).toBeCloseTo(((1_600_000 - 1_500_000) / 1_500_000) * 100, 3)
    expect(flow.value as number).toBeGreaterThan(50)
    expect(flow.source).toMatch(/DefiLlama/)
    expect(flow.note).toMatch(/Proto A/)
    expect(hot.tvlUsd).toBe(1_600_000)
    expect(hot.tvlChange24hUsd).toBe(100_000)
    expect(hot.tvlCoverage).toBe(2)
    expect(hot.tvlSources[0]).toBe('Proto A')
    const cold = r.narratives.find((n) => n.id === 'cold')!
    const coldFlow = cold.components.find((c) => c.key === 'flow')!
    expect(coldFlow.value).toBeNull()
    expect(coldFlow.applied).toBe(0)
    expect(coldFlow.note).toMatch(/No protocol or chain/)
    expect(cold.volumeBalance as number).toBeLessThan(0)
    // DefiLlama unreadable: nothing is scored on flow and the note says why
    const off = scoreNarratives({ definitions: defs, markets, perps, trending: null, categories: null, history: {}, now, flows: null }, DEFAULT_WEIGHTS)
    expect(off.narratives[0]!.components.find((c) => c.key === 'flow')!.note).toMatch(/could not be read/)
  })
})

describe('helpers', () => {
  it('builds a cap-weighted hourly index starting at 100', () => {
    const idx = buildIndex7d(markets.slice(0, 2))
    expect(idx.length).toBe(HOURS)
    expect(idx[0]).toBeCloseTo(100, 6)
    expect(idx[HOURS - 1]).toBeGreaterThan(100)
  })

  it('money flow is positive when the volume sits in rising assets', () => {
    expect(moneyFlowRaw(markets.slice(0, 2))).toBeGreaterThan(0)
    expect(moneyFlowRaw(markets.slice(2))).toBeLessThan(0)
    expect(moneyFlowRaw([])).toBeNull()
  })

  it('picks the stored reading closest to a day back inside the window', () => {
    const now = 100 * 3_600_000
    const h = [
      { at: now - 30 * 3_600_000, score: 1, volume24h: 1, marketCap: 1 },
      { at: now - 25 * 3_600_000, score: 2, volume24h: 1, marketCap: 1 },
      { at: now - 2 * 3_600_000, score: 3, volume24h: 1, marketCap: 1 },
      { at: now - 10 * 60_000, score: 4, volume24h: 1, marketCap: 1 },
    ]
    expect(priorReading(h, now)?.score).toBe(2)
    expect(priorReading([h[3]!], now)).toBeNull()
  })

  it('correlates the narrative indices', () => {
    const { narratives } = scoreNarratives({ definitions: defs, markets, perps: null, trending: null, categories: null, history: {}, now: 0 }, DEFAULT_WEIGHTS)
    const m = correlationMatrix(narratives)
    expect(m.ids.length).toBe(2)
    expect(m.matrix[0]![0]).toBe(1)
    expect(m.matrix[0]![1]).toBe(m.matrix[1]![0])
  })

  it('projects a daily index at the given weights', () => {
    const day = 86_400
    const history = { a: [1, 2, 3, 4].map((d, i) => ({ t: d * day, p: 10 + i })), b: [1, 2, 3, 4].map((d) => ({ t: d * day, p: 5 })) }
    const r = dailyNarrativeIndex([{ id: 'a', weight: 0.5 }, { id: 'b', weight: 0.5 }, { id: 'x', weight: 0 }], history)
    expect(r.used).toBe(2)
    expect(r.skipped).toEqual(['x'])
    expect(r.points[0]!.value).toBeCloseTo(100, 6)
    expect(r.points[3]!.value).toBeCloseTo(50 * (13 / 10) + 50, 3)
  })
})

describe('classify', () => {
  it('follows the printed rules', () => {
    expect(classify({ score: 75, change24h: 1, change7d: 2, delta: null })).toBe('STRONG')
    expect(classify({ score: 60, change24h: 2, change7d: 3, delta: null })).toBe('ACCELERATING')
    expect(classify({ score: 60, change24h: 2, change7d: 3, delta: 3 })).toBe('ACCELERATING')
    expect(classify({ score: 30, change24h: -1, change7d: 1, delta: null })).toBe('DECLINING')
    expect(classify({ score: 50, change24h: -5, change7d: -2, delta: null })).toBe('DECLINING')
    expect(classify({ score: 50, change24h: -1, change7d: 4, delta: null })).toBe('WEAKENING')
    expect(classify({ score: 50, change24h: 1, change7d: 4, delta: null })).toBe('EMERGING')
  })
})

describe('weights', () => {
  it('parses, serialises and rejects malformed strings', () => {
    expect(parseWeights('10,20,30,20,10,10')).toEqual({ momentum: 10, volume: 20, activity: 30, attention: 20, flow: 10, correlation: 10 })
    expect(parseWeights('1,2')).toEqual(DEFAULT_WEIGHTS)
    expect(parseWeights('a,b,c,d,e,f')).toEqual(DEFAULT_WEIGHTS)
    expect(serializeWeights(DEFAULT_WEIGHTS)).toBe('25,20,20,15,10,10')
  })

  it('normalises to 100 and redistributes missing components', () => {
    const n = normalizeWeights({ momentum: 50, volume: 50, activity: 0, attention: 0, flow: 0, correlation: 0 })
    expect(n.momentum).toBe(50)
    const a = appliedWeights(DEFAULT_WEIGHTS, { momentum: true, volume: true, activity: false, attention: true, flow: true, correlation: true })
    expect(a.activity).toBe(0)
    expect(Math.round(Object.values(a).reduce((s, v) => s + v, 0))).toBe(100)
    expect(a.momentum).toBeCloseTo(31.25, 2)
  })
})
