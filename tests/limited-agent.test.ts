import { describe, expect, it } from 'vitest'

import { limitedAnswer } from '@/lib/ai/limited'
import type { Snapshot } from '@/lib/market-data/snapshot'
import { correlationMatrix } from '@/lib/narrative-engine/correlation'
import type { NarrativeScore } from '@/lib/narrative-engine/types'
import { DEFAULT_WEIGHTS } from '@/lib/narrative-engine/types'

function narrative(id: string, name: string, score: number, change24h: number, classification: NarrativeScore['classification']): NarrativeScore {
  const index7d = Array.from({ length: 168 }, (_, i) => 100 + Math.sin(i / 7 + score) * 3)
  return {
    id,
    name,
    description: '',
    score,
    previousScore: null,
    delta: null,
    classification,
    components: ['momentum', 'volume', 'activity', 'attention', 'flow', 'correlation'].map((key) => ({ key: key as NarrativeScore['components'][number]['key'], label: key, value: 50, weight: 16.7, applied: 16.7, raw: 0, unit: '', source: '', note: '' })),
    marketCap: 1e9,
    volume24h: 1e8,
    turnover: 0.1,
    change1h: 0,
    change24h,
    change7d: change24h * 2,
    change30d: change24h * 3,
    assetCount: 2,
    perpCount: 1,
    dominance: 0.6,
    volatility7d: 80,
    cohesion: 0.6,
    index7d,
    assets: [
      { id: `${id}-1`, symbol: 'ONE', name: 'One', image: null, perp: 'ONE', price: 1, marketCap: 6e8, volume24h: 6e7, change1h: 0, change24h: change24h + 1, change7d: 1, change30d: 1, weight: 0.6, spark: [], trending: false, tvl: null },
      { id: `${id}-2`, symbol: 'TWO', name: 'Two', image: null, perp: null, price: 1, marketCap: 4e8, volume24h: 4e7, change1h: 0, change24h: change24h - 1, change7d: 1, change30d: 1, weight: 0.4, spark: [], trending: false, tvl: null },
    ],
    category: null,
    trendingHits: [],
    perpVolume24h: 1e7,
    perpOpenInterestUsd: 2e6,
    tvlUsd: 0,
    tvlChange24hUsd: 0,
    tvlCoverage: 0,
    tvlSources: [],
    volumeBalance: null,
  }
}

const narratives = [narrative('ai-agents', 'AI AGENTS', 72, 4, 'STRONG'), narrative('defi', 'DEFI', 55, 1, 'EMERGING'), narrative('memecoins', 'MEMECOINS', 30, -6, 'DECLINING')]

const snapshot: Snapshot = {
  generatedAt: Date.UTC(2026, 11, 13, 14),
  dataAsOf: Date.UTC(2026, 11, 13, 13, 55),
  sample: false,
  sources: [],
  weights: DEFAULT_WEIGHTS,
  universe: { assetCount: 6, marketCap: 3e9, volume24h: 3e8, change24h: 0.5, change7d: 1, medianTurnover: 0.1 },
  narratives,
  correlation: correlationMatrix(narratives),
  perps: [{ symbol: 'ONE', base: 'ONE', tickSize: 0.01, lotSize: 1, maxLeverage: 10, isolatedOnly: false, minNotional: 10, maxNotional: 1e6, listedAt: 0, mark: 1, mid: 1, oracle: 1, funding: 0.0003, nextFunding: null, openInterest: 1e6, openInterestUsd: 1e6, volume24h: 1e7, yesterdayPrice: 1, change24h: 0, timestamp: 0 }],
  trending: [],
  mappingGeneratedAt: '2026-12-13T14:07:22Z',
}

describe('limited analysis mode', () => {
  it('stamps every answer with the data time', () => {
    expect(limitedAnswer('help', snapshot)).toMatch(/^DATA AS OF 2026-12-13 13:55 UTC/)
  })

  it('analyses a narrative addressed by name or alias', () => {
    const a = limitedAnswer('why is AI AGENTS gaining momentum', snapshot)
    expect(a).toMatch(/Rank: 1 of 3/)
    expect(a).toMatch(/Strength score: 72\.0/)
    expect(a).toMatch(/Assessment:/)
    expect(limitedAnswer('analyze memes', snapshot)).toMatch(/MEMECOINS/)
  })

  it('compares two narratives and prints their correlation', () => {
    const c = limitedAnswer('compare defi and memecoins', snapshot)
    expect(c).toMatch(/Comparing DEFI vs MEMECOINS/)
    expect(c).toMatch(/Correlation \(7d hourly\): -?\d\.\d\d/)
  })

  it('lists weakening narratives and the market structure', () => {
    expect(limitedAnswer('which narratives are weakening', snapshot)).toMatch(/MEMECOINS: 30\.0 DECLINING/)
    expect(limitedAnswer('market structure', snapshot)).toMatch(/Leading: AI AGENTS 72/)
    expect(limitedAnswer('funding', snapshot)).toMatch(/Highest hourly funding/)
    expect(limitedAnswer('explain the score', snapshot)).toMatch(/Narrative Strength Score/)
  })

  it('never invents a narrative', () => {
    expect(limitedAnswer('tell me about dogs', snapshot)).toMatch(/No narrative recognised/)
  })
})
