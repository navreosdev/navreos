import 'server-only'

import narrativesFile from '@/config/narratives.json'
import sampleCategories from '@/data/sample/categories.json'
import sampleMarkets from '@/data/sample/markets.json'
import samplePerps from '@/data/sample/perps.json'
import sampleTrending from '@/data/sample/trending.json'
import { correlationMatrix, type CorrelationMatrix } from '@/lib/narrative-engine/correlation'
import { scoreNarratives } from '@/lib/narrative-engine/scoring'
import { DEFAULT_WEIGHTS, type NarrativeDefinition, type NarrativeScore, type UniverseStats, type Weights } from '@/lib/narrative-engine/types'
import { cached } from '@/lib/server/cache'
import { loadSignals, recordScores, signalHistory } from '@/lib/server/signals'

import { categoryRowsToStats, COINGECKO_LABEL, fetchCategories, fetchMarkets, fetchTrending, marketRowsToAssets, trendingToSnapshot } from './coingecko'
import { fetchTvlFlows } from './defillama'
import { fetchPerpMarkets, toPerpMarkets } from './pacifica/server'
import type { AssetMarket, CategoryStat, PerpMarket, TrendingSnapshot, TvlFlow } from './types'

export const DEFINITIONS: NarrativeDefinition[] = (narrativesFile as { narratives: NarrativeDefinition[] }).narratives
export const UNIVERSE_IDS: string[] = [...new Set(DEFINITIONS.flatMap((n) => n.assets.map((a) => a.id)))]
export const MAPPING_GENERATED_AT: string = (narrativesFile as { generatedAt: string }).generatedAt

export type SourceState = 'live' | 'stale' | 'sample' | 'off'

export interface SourceStatus {
  id: 'markets' | 'categories' | 'trending' | 'perps' | 'tvl'
  label: string
  state: SourceState
  /** When the data shown was read (ms); for a sample, when it was recorded. */
  at: number | null
  note: string | null
}

export interface Snapshot {
  generatedAt: number
  /** Timestamp of the market rows the scores were computed from. */
  dataAsOf: number
  sample: boolean
  sources: SourceStatus[]
  weights: Weights
  universe: UniverseStats
  narratives: NarrativeScore[]
  correlation: CorrelationMatrix
  perps: PerpMarket[]
  trending: string[]
  mappingGeneratedAt: string
}

interface Loaded<T> {
  value: T
  at: number
  state: SourceState
  note: string | null
}

const sampleOf = <T>(file: { recordedAt: string; data: unknown }, parse: (raw: unknown) => T, label: string): Loaded<T> => ({ value: parse(file.data), at: Date.parse(file.recordedAt), state: 'sample', note: `${label} could not be read; showing the recorded sample dataset.` })

async function load<T>(key: string, ttl: number, loader: () => Promise<T>, fallback: () => Loaded<T>, staleMs?: number): Promise<Loaded<T>> {
  try {
    const r = await cached(key, ttl, loader, staleMs)
    return { value: r.value, at: r.at, state: r.stale ? 'stale' : 'live', note: r.stale && r.error ? `Last refresh failed: ${r.error}` : null }
  } catch (error) {
    const fb = fallback()
    return { ...fb, note: `${fb.note ?? ''} ${error instanceof Error ? error.message : ''}`.trim() }
  }
}

export const loadMarkets = () => load<AssetMarket[]>('cg:markets', 180_000, () => fetchMarkets(UNIVERSE_IDS), () => sampleOf(sampleMarkets as { recordedAt: string; data: unknown }, marketRowsToAssets, COINGECKO_LABEL))
const loadCategories = () => load<CategoryStat[]>('cg:categories', 900_000, fetchCategories, () => sampleOf(sampleCategories as { recordedAt: string; data: unknown }, categoryRowsToStats, 'CoinGecko categories'))
const loadTrending = () => load<TrendingSnapshot>('cg:trending', 600_000, fetchTrending, () => sampleOf(sampleTrending as { recordedAt: string; data: unknown }, trendingToSnapshot, 'CoinGecko trending'))
export const loadPerps = () => load<PerpMarket[]>('pacifica:markets', 15_000, fetchPerpMarkets, () => sampleOf(samplePerps as { recordedAt: string; data: { info: unknown; prices: unknown } }, (raw) => toPerpMarkets((raw as { info: unknown; prices: unknown }).info, (raw as { info: unknown; prices: unknown }).prices), 'Pacifica'))
/** Value locked is slow-moving: refreshed every 30 minutes, served stale for a day while a refresh fails. No sample: an unreadable source leaves the component unscored. */
const loadFlows = () => load<Record<string, TvlFlow> | null>('llama:tvl', 1_800_000, () => fetchTvlFlows(UNIVERSE_IDS), () => ({ value: null, at: Date.now(), state: 'off', note: 'DefiLlama value locked could not be read; the capital flow component is not scored.' }), 86_400_000)

export async function getSnapshot(weights: Weights = DEFAULT_WEIGHTS): Promise<Snapshot> {
  const [markets, categories, trending, perps, flows] = await Promise.all([loadMarkets(), loadCategories(), loadTrending(), loadPerps(), loadFlows(), loadSignals()])
  const now = Date.now()
  const sample = markets.state === 'sample'
  const scored = scoreNarratives({ definitions: DEFINITIONS, markets: markets.value, perps: perps.value, trending: trending.state === 'off' ? null : trending.value, categories: categories.value, flows: flows.value, history: signalHistory(), now }, weights)
  if (!sample && markets.state === 'live') void recordScores(markets.at, scored.narratives)
  const covered = flows.value ? Object.keys(flows.value).length : 0
  return {
    generatedAt: now,
    dataAsOf: markets.at,
    sample,
    sources: [
      { id: 'markets', label: COINGECKO_LABEL, state: markets.state, at: markets.at, note: markets.note },
      { id: 'categories', label: 'CoinGecko categories', state: categories.state, at: categories.at, note: categories.note },
      { id: 'trending', label: 'CoinGecko trending', state: trending.state, at: trending.at, note: trending.note },
      { id: 'perps', label: 'Pacifica perpetuals', state: perps.state, at: perps.at, note: perps.note },
      { id: 'tvl', label: 'DefiLlama value locked', state: flows.state, at: flows.at, note: flows.note ?? (flows.value ? `${covered} of ${UNIVERSE_IDS.length} assets report value locked` : null) },
    ],
    weights,
    universe: scored.universe,
    narratives: scored.narratives,
    correlation: correlationMatrix(scored.narratives),
    perps: perps.value,
    trending: trending.value.coinIds,
    mappingGeneratedAt: MAPPING_GENERATED_AT,
  }
}

export function definitionOf(id: string): NarrativeDefinition | null {
  return DEFINITIONS.find((n) => n.id === id) ?? null
}
