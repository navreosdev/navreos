import type { AssetMarket, CategoryStat, PerpMarket, TrendingSnapshot, TvlFlow } from '@/lib/market-data/types'

export type ComponentKey = 'momentum' | 'volume' | 'activity' | 'attention' | 'flow' | 'correlation'

/** Weights in percent. They are renormalised over the components that have data. */
export type Weights = Record<ComponentKey, number>

export const COMPONENT_KEYS: ComponentKey[] = ['momentum', 'volume', 'activity', 'attention', 'flow', 'correlation']

export const DEFAULT_WEIGHTS: Weights = { momentum: 25, volume: 20, activity: 20, attention: 15, flow: 10, correlation: 10 }

export const COMPONENT_LABELS: Record<ComponentKey, string> = {
  momentum: 'Market momentum',
  volume: 'Volume acceleration',
  activity: 'Venue activity',
  attention: 'Social attention',
  flow: 'Capital flow',
  correlation: 'Asset correlation',
}

export interface Component {
  key: ComponentKey
  label: string
  /** 0–100, or null when the source for it is not available. */
  value: number | null
  /** Requested weight (percent). */
  weight: number
  /** Weight actually applied after renormalisation (percent). 0 when value is null. */
  applied: number
  /** The measured quantity before mapping, with its unit, for the transparency panel. */
  raw: number | null
  unit: string
  source: string
  note: string
}

export type Classification = 'EMERGING' | 'ACCELERATING' | 'STRONG' | 'WEAKENING' | 'DECLINING'

export interface NarrativeAsset {
  id: string
  symbol: string
  name: string
  image: string | null
  /** Pacifica perpetual market symbol when one exists. */
  perp: string | null
  price: number
  marketCap: number
  volume24h: number
  change1h: number | null
  change24h: number | null
  change7d: number | null
  change30d: number | null
  /** Share of the narrative's market capitalisation (0–1). */
  weight: number
  /** 24 points of the last 7 days, oldest first, for sparklines. */
  spark: number[]
  trending: boolean
  /** Value locked attributed to this asset on DefiLlama (USD), null when it reports none. */
  tvl: number | null
}

export interface NarrativeDefinition {
  id: string
  name: string
  description: string
  source: { kind: 'coingecko-category'; category: string } | { kind: 'curated-list' }
  assets: { id: string; symbol: string; name: string; image?: string | null; perp: string | null; marketCapRank?: number | null }[]
}

export interface NarrativeScore {
  id: string
  name: string
  description: string
  score: number
  previousScore: number | null
  /** Score change against the stored reading from about a day earlier, when one exists. */
  delta: number | null
  classification: Classification
  components: Component[]
  marketCap: number
  volume24h: number
  turnover: number
  change1h: number | null
  change24h: number | null
  change7d: number | null
  change30d: number | null
  assetCount: number
  perpCount: number
  /** Largest asset's share of the narrative cap (0–1). */
  dominance: number
  /** Annualised volatility (%) of the hourly 7-day narrative index. */
  volatility7d: number | null
  /** Average pairwise correlation of hourly returns among the assets (−1..1). */
  cohesion: number | null
  /** Hourly cap-weighted index over the last 7 days, 100 at the first point. */
  index7d: number[]
  assets: NarrativeAsset[]
  category: CategoryStat | null
  trendingHits: string[]
  perpVolume24h: number
  perpOpenInterestUsd: number
  /** Value locked across the basket's protocols and chains (DefiLlama), USD. 0 when none reports TVL. */
  tvlUsd: number
  /** Change in that value over 24 hours, USD. */
  tvlChange24hUsd: number
  /** Assets of the basket with a TVL reading. */
  tvlCoverage: number
  /** Largest contributors to the basket's TVL. */
  tvlSources: string[]
  /** Volume-weighted direction of the assets' 24h moves, −1..1 (a price-volume balance, not a fund flow). */
  volumeBalance: number | null
}

export interface SignalReading {
  at: number
  score: number
  volume24h: number
  marketCap: number
}

export interface ScoreInput {
  definitions: NarrativeDefinition[]
  markets: AssetMarket[]
  perps: PerpMarket[] | null
  trending: TrendingSnapshot | null
  categories: CategoryStat[] | null
  /** Value locked per asset id (DefiLlama); null or absent when the source could not be read. */
  flows?: Record<string, TvlFlow> | null
  /** Earlier readings per narrative id, oldest first. */
  history: Record<string, SignalReading[]>
  now: number
}

export interface UniverseStats {
  assetCount: number
  marketCap: number
  volume24h: number
  change24h: number | null
  change7d: number | null
  medianTurnover: number
}
