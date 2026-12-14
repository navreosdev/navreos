import type { SourceStatus } from '@/lib/market-data/snapshot'

import type { Candle, Category, Composition, ConstituentQuote, Freshness, FundingRecord, IndexMarketDefinition, Interval, RebalanceEvent } from './types'

/** Shapes the index-markets API answers with. Shared by the server and the browser; no server-only imports here. */
export type EngineMode = 'live' | 'sample'
export type MarketStatus = 'active' | 'halted' | 'pending' | 'sample'

export interface EngineStatus {
  mode: EngineMode
  backend: 'blob' | 'file' | 'memory'
  label: string
  lastTickAt: number
  tickCount: number
  ledgerWrittenAt: number | null
  seriesFlushedAt: number | null
  /** When the market rows the quotes rest on were read (ms). */
  marketsAt: number
  sources: SourceStatus[]
  note: string | null
}

export interface FundingView {
  /** Hourly rate as a fraction; positive = longs pay. */
  rate: number
  coverage: number
  capped: boolean
  nextAt: number
  legs: { id: string; symbol: string; weight: number; rate: number }[]
}

export interface IndexMarketSummary {
  id: string
  symbol: string
  perpSymbol: string
  name: string
  category: Category
  narrativeId: string
  description: string
  status: MarketStatus
  freshness: Freshness
  /** Current index value (the perpetual's mark), null while pending. */
  price: number | null
  asOf: number | null
  change24h: number | null
  high24h: number | null
  low24h: number | null
  /** Basket-weighted 24h traded volume of the constituents (USD): a measure of the underlying market, not of this perpetual. */
  constituentVolume24h: number | null
  /** Weighted venue open interest of the constituents with a perpetual market (USD) and the share of weight it covers. */
  venueOpenInterestUsd: number | null
  venueCoverage: number
  assetCount: number
  eligibleCount: number
  narrativeScore: number | null
  classification: string | null
  funding: FundingView | null
  spark: number[]
  version: number
  weighting: IndexMarketDefinition['methodology']['weighting']
  schedule: IndexMarketDefinition['methodology']['rebalance']
  nextRebalanceAt: number | null
  lastRebalanceAt: number | null
  maxLeverage: number
  notes: string[]
}

export interface ConstituentView {
  id: string
  symbol: string
  name: string
  image: string | null
  /** Drifted weight now. */
  weight: number
  /** Weight set at the last rebalance. */
  targetWeight: number
  units: number
  price: number | null
  source: ConstituentQuote['source'] | null
  priceAt: number | null
  stale: boolean
  aged: boolean
  change24h: number | null
  volume24h: number | null
  marketCap: number | null
  perp: string | null
  venueMark: number | null
  venueFunding: number | null
}

export interface IndexStats {
  return24h: number | null
  return7d: number | null
  return30d: number | null
  returnInception: number | null
  volatility30d: number | null
  drawdownInception: number | null
  hhi: number
  effectiveN: number
  largest: { id: string; weight: number } | null
  inceptionAt: number | null
  daysLive: number | null
}

export interface IndexMarketDetail extends IndexMarketSummary {
  definition: IndexMarketDefinition
  composition: ConstituentView[]
  current: Composition | null
  excluded: Composition['excluded']
  rebalances: RebalanceEvent[]
  rebalanceCount: number
  nextRebalance: { dueAt: number | null; reason: string; thresholdDrift: { id: string | null; pp: number } | null }
  fundingHistory: FundingRecord[]
  fundingSummary: { meanHourly: number | null; annualisedPct: number | null; readings: number }
  stats: IndexStats
  backfillNotes: string[]
  /** Venue legs that replicate the basket for the share of weight that has a perpetual market. */
  replication: { id: string; symbol: string; venueSymbol: string; weight: number; mark: number | null }[]
}

export interface IndexMarketsResponse {
  at: number
  engine: EngineStatus
  markets: IndexMarketSummary[]
}

export interface IndexMarketResponse {
  at: number
  engine: EngineStatus
  market: IndexMarketDetail
}

export interface IndexCandlesResponse {
  market: string
  interval: Interval
  candles: Candle[]
  /** First bucket the engine recorded itself (seconds), null when none yet. */
  engineFrom: number | null
  /** Where the candles before that come from, when any. */
  derivedFrom: string | null
  note: string
  at: number
}

export interface IndexFundingResponse {
  market: string
  perpSymbol: string
  records: FundingRecord[]
  summary: { meanHourly: number | null; annualisedPct: number | null; readings: number }
  current: FundingView | null
  at: number
}
