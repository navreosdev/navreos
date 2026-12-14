import type { AssetMarket, TvlFlow } from '@/lib/market-data/types'

import { classify } from './classify'
import { clamp, downsample, logReturns, mean, median, pearson, round, squash, stdev } from './math'
import { COMPONENT_KEYS, COMPONENT_LABELS, type Component, type ComponentKey, type NarrativeAsset, type NarrativeScore, type ScoreInput, type SignalReading, type UniverseStats, type Weights } from './types'
import { appliedWeights, normalizeWeights } from './weights'

/**
 * The Narrative Strength Score, 0–100.
 *
 *   score = Σ weight_i · component_i  over the components with data, weights renormalised to 100.
 *
 * Every component is a measured quantity mapped to 0–100 through tanh (50 = neutral). The mapping constants
 * are printed in each component's note so the number can be checked by hand. The score is an analytical
 * indicator of where attention and capital are today; it does not predict anything.
 */

const SOURCE_CG = 'CoinGecko market rows'
const SOURCE_PACIFICA = 'Pacifica perpetuals (Solana)'
const SOURCE_TRENDING = 'CoinGecko trending search'
const SOURCE_TVL = 'DefiLlama value locked (protocols and chains)'

interface Agg {
  marketCap: number
  volume24h: number
  change1h: number | null
  change24h: number | null
  change7d: number | null
  change30d: number | null
}

function capWeighted(assets: AssetMarket[], pick: (a: AssetMarket) => number | null): number | null {
  let w = 0
  let s = 0
  for (const a of assets) {
    const v = pick(a)
    if (v === null || !Number.isFinite(v) || a.marketCap <= 0) continue
    w += a.marketCap
    s += a.marketCap * v
  }
  return w > 0 ? s / w : null
}

function aggregate(assets: AssetMarket[]): Agg {
  return {
    marketCap: assets.reduce((s, a) => s + a.marketCap, 0),
    volume24h: assets.reduce((s, a) => s + a.volume24h, 0),
    change1h: capWeighted(assets, (a) => a.change1h),
    change24h: capWeighted(assets, (a) => a.change24h),
    change7d: capWeighted(assets, (a) => a.change7d),
    change30d: capWeighted(assets, (a) => a.change30d),
  }
}

/** Hourly cap-weighted index of the assets' 7-day sparklines, 100 at the first common point. */
export function buildIndex7d(assets: AssetMarket[]): number[] {
  const usable = assets.filter((a) => a.sparkline7d.length >= 24 && a.marketCap > 0)
  if (usable.length === 0) return []
  const n = Math.min(...usable.map((a) => a.sparkline7d.length))
  const totalCap = usable.reduce((s, a) => s + a.marketCap, 0)
  const out: number[] = []
  for (let i = 0; i < n; i += 1) {
    let v = 0
    for (const a of usable) {
      const series = a.sparkline7d.slice(a.sparkline7d.length - n)
      const first = series[0] as number
      v += (a.marketCap / totalCap) * ((series[i] as number) / first) * 100
    }
    out.push(round(v, 3))
  }
  return out
}

/** Average pairwise Pearson correlation of hourly log returns among the assets. */
export function cohesionOf(assets: AssetMarket[]): number | null {
  const series = assets.filter((a) => a.sparkline7d.length >= 48).map((a) => a.sparkline7d)
  if (series.length < 2) return null
  const n = Math.min(...series.map((s) => s.length))
  const returns = series.map((s) => logReturns(s.slice(s.length - n)))
  const pairs: number[] = []
  for (let i = 0; i < returns.length; i += 1) {
    for (let j = i + 1; j < returns.length; j += 1) {
      const r = pearson(returns[i] as number[], returns[j] as number[])
      if (r !== null) pairs.push(r)
    }
  }
  return pairs.length ? mean(pairs) : null
}

export function volatilityOf(index: number[]): number | null {
  const r = logReturns(index)
  if (r.length < 24) return null
  return round(stdev(r) * Math.sqrt(24 * 365) * 100, 1)
}

export function universeStats(markets: AssetMarket[]): UniverseStats {
  const agg = aggregate(markets)
  const turnovers = markets.filter((m) => m.marketCap > 0).map((m) => m.volume24h / m.marketCap)
  return { assetCount: markets.length, marketCap: agg.marketCap, volume24h: agg.volume24h, change24h: agg.change24h, change7d: agg.change7d, medianTurnover: median(turnovers) }
}

function component(key: ComponentKey, value: number | null, raw: number | null, unit: string, source: string, note: string, weights: Weights, applied: Weights): Component {
  return { key, label: COMPONENT_LABELS[key], value: value === null ? null : round(value, 1), weight: round(weights[key], 1), applied: round(applied[key], 1), raw: raw === null ? null : round(raw, 4), unit, source, note }
}

/** The stored reading from roughly a day ago (at least `minAge` old), for score deltas and volume acceleration. */
export function priorReading(history: SignalReading[] | undefined, now: number, minAgeMs = 3_600_000, maxAgeMs = 36 * 3_600_000): SignalReading | null {
  if (!history || history.length === 0) return null
  let best: SignalReading | null = null
  for (const r of history) {
    const age = now - r.at
    if (age < minAgeMs || age > maxAgeMs) continue
    if (!best || Math.abs(age - 24 * 3_600_000) < Math.abs(now - best.at - 24 * 3_600_000)) best = r
  }
  return best
}

/** Value locked across a basket: the sum over its assets that DefiLlama reports, now and 24 hours ago. */
export function tvlFlowOf(assetIds: string[], flows: Record<string, TvlFlow> | null | undefined): { tvl: number; prior: number; coverage: number; names: string[] } {
  let tvl = 0
  let prior = 0
  let coverage = 0
  const names: { name: string; tvl: number }[] = []
  for (const id of assetIds) {
    const f = flows?.[id]
    if (!f || !(f.tvl > 0) || !(f.tvlPrior > 0)) continue
    tvl += f.tvl
    prior += f.tvlPrior
    coverage += 1
    for (const name of f.names) names.push({ name, tvl: f.tvl })
  }
  names.sort((a, b) => b.tvl - a.tvl)
  return { tvl, prior, coverage, names: [...new Set(names.map((n) => n.name))].slice(0, 4) }
}

export function scoreNarratives(input: ScoreInput, requested: Weights): { narratives: NarrativeScore[]; universe: UniverseStats } {
  const weights = normalizeWeights(requested)
  const byId = new Map(input.markets.map((m) => [m.id, m]))
  const universe = universeStats(input.markets)
  const trendingIds = new Set(input.trending?.coinIds ?? [])
  const trendingCategories = new Set((input.trending?.categoryNames ?? []).map((n) => n.toLowerCase()))
  const perpBySymbol = new Map((input.perps ?? []).map((p) => [p.symbol, p]))
  const categoryById = new Map((input.categories ?? []).map((c) => [c.id, c]))
  const flows = input.flows ?? null

  // Universe-relative references, computed once.
  const universeMomentum = momentumRaw(universe.change24h, universe.change7d)
  // Venue reference: the median per-market turnover (volume ÷ open interest). The aggregate would be set by BTC and ETH alone.
  const perpTurnovers = (input.perps ?? []).filter((p) => p.openInterestUsd > 0).map((p) => p.volume24h / p.openInterestUsd)
  const venueTurnover = perpTurnovers.length ? median(perpTurnovers) : null

  const narratives: NarrativeScore[] = input.definitions.map((def) => {
    const assets = def.assets.map((a) => byId.get(a.id)).filter((a): a is AssetMarket => a !== undefined)
    const agg = aggregate(assets)
    const totalCap = agg.marketCap
    const index7d = buildIndex7d(assets)
    const cohesion = cohesionOf(assets)
    const trendingHits = def.assets.filter((a) => trendingIds.has(a.id)).map((a) => a.symbol)
    const categoryName = def.source.kind === 'coingecko-category' ? (categoryById.get(def.source.category)?.name ?? def.name) : def.name
    const categoryTrending = trendingCategories.has(def.name.toLowerCase()) || trendingCategories.has(categoryName.toLowerCase())
    const perps = def.assets.map((a) => (a.perp ? perpBySymbol.get(a.perp) : undefined)).filter((p): p is NonNullable<typeof p> => p !== undefined)
    const perpVolume = perps.reduce((s, p) => s + p.volume24h, 0)
    const perpOi = perps.reduce((s, p) => s + p.openInterestUsd, 0)
    const history = input.history[def.id]
    const prior = priorReading(history, input.now)

    // 1. Momentum: 24h and 7d cap-weighted returns, relative to the universe.
    const ownMomentum = momentumRaw(agg.change24h, agg.change7d)
    const momentumValue = ownMomentum === null ? null : squash(ownMomentum - 0.5 * (universeMomentum ?? 0), 6)

    // 2. Volume: acceleration against the stored reading from earlier (closest to a day back, at least an hour old);
    //    until one exists, volume intensity: turnover against the universe median.
    const turnover = totalCap > 0 ? agg.volume24h / totalCap : 0
    const priorAgeH = prior ? round((input.now - prior.at) / 3_600_000, 1) : null
    let volumeRaw: number | null
    let volumeNote: string
    if (prior && prior.volume24h > 0 && agg.volume24h > 0) {
      volumeRaw = Math.log2(agg.volume24h / prior.volume24h)
      volumeNote = `Acceleration: log2(24h volume now ÷ 24h volume in the stored reading from ${priorAgeH} h ago). Mapped through tanh(x ÷ 1.5).`
    } else {
      volumeRaw = totalCap > 0 && universe.medianTurnover > 0 && agg.volume24h > 0 ? Math.log2(turnover / universe.medianTurnover) : null
      volumeNote = 'Intensity fallback: log2(turnover ÷ universe median turnover), turnover = 24h volume ÷ market cap. Becomes acceleration against a stored reading once one at least an hour old exists. Mapped through tanh(x ÷ 1.5).'
    }
    const volumeValue = volumeRaw === null ? null : squash(volumeRaw, 1.5)

    // 3. Venue activity: how fast this narrative's open interest turns over on the Solana perpetual venue, against the venue as a whole.
    const activityRaw = perps.length > 0 && perpOi > 0 && venueTurnover ? Math.log2(perpVolume / perpOi / venueTurnover) : null
    const activityValue = activityRaw === null ? null : squash(activityRaw, 1.5)

    // 4. Attention: trending search hits among the narrative's assets.
    const attentionRaw = input.trending ? trendingHits.length / Math.max(1, def.assets.length) : null
    const attentionValue = attentionRaw === null ? null : clamp(20 + 240 * attentionRaw + (categoryTrending ? 25 : 0), 0, 100)

    // 5. Capital flow: the 24h change in value locked across the basket's protocols and chains (DefiLlama), in percent.
    const tvl = tvlFlowOf(
      def.assets.map((a) => a.id),
      flows,
    )
    const flowRaw = tvl.prior > 0 ? ((tvl.tvl - tvl.prior) / tvl.prior) * 100 : null
    const flowValue = flowRaw === null ? null : squash(flowRaw, 3)
    const flowNote =
      flows === null
        ? 'DefiLlama could not be read for this snapshot, so this component is not scored and its weight goes to the others.'
        : flowRaw === null
          ? 'No protocol or chain in this basket reports value locked on DefiLlama, so this component is not scored and its weight goes to the others.'
          : `Σ(TVL now − TVL 24h ago) ÷ Σ TVL 24h ago over ${tvl.coverage} asset${tvl.coverage === 1 ? '' : 's'} of the basket with value locked (${tvl.names.join(', ')}${tvl.names.length < tvl.coverage ? ', …' : ''}). TVL is read from chain state in USD, so the change includes the price move of the locked assets. Mapped through tanh(x ÷ 3).`

    // 6. Correlation: cohesion of the basket, 0–100 from −1..1 (negative correlation counts as zero).
    const correlationValue = cohesion === null ? null : clamp(cohesion * 100, 0, 100)

    const values: Record<ComponentKey, number | null> = { momentum: momentumValue, volume: volumeValue, activity: activityValue, attention: attentionValue, flow: flowValue, correlation: correlationValue }
    const available = Object.fromEntries(COMPONENT_KEYS.map((k) => [k, values[k] !== null])) as Record<ComponentKey, boolean>
    const applied = appliedWeights(weights, available)
    let score = 0
    for (const k of COMPONENT_KEYS) if (values[k] !== null) score += (applied[k] / 100) * (values[k] as number)
    score = round(clamp(score, 0, 100), 1)

    const components: Component[] = [
      component('momentum', momentumValue, ownMomentum, '% daily-equivalent', SOURCE_CG, '0.6 × 24h return + 0.4 × (7d return ÷ 3), cap-weighted, minus half the universe figure. Mapped through tanh(x ÷ 6).', weights, applied),
      component('volume', volumeValue, volumeRaw, 'log2 ratio', SOURCE_CG, volumeNote, weights, applied),
      component('activity', activityValue, activityRaw, 'log2 ratio', SOURCE_PACIFICA, perps.length ? `log2((24h perp volume ÷ open interest) ÷ the same ratio for the whole venue) over ${perps.length} listed market${perps.length === 1 ? '' : 's'}: how fast this narrative's open interest turns over against the venue. Mapped through tanh(x ÷ 1.5).` : 'No asset of this narrative has a perpetual market on the venue, so this component is not scored and its weight goes to the others.', weights, applied),
      component('attention', attentionValue, attentionRaw, 'share of assets trending', SOURCE_TRENDING, input.trending ? `20 + 240 × share of the narrative's assets in CoinGecko's trending search list${categoryTrending ? ' + 25 for the category itself trending' : ''}.` : 'Trending data was not available for this snapshot; the weight goes to the other components.', weights, applied),
      component('flow', flowValue, flowRaw, '% of value locked, 24h', SOURCE_TVL, flowNote, weights, applied),
      component('correlation', correlationValue, cohesion, 'mean pairwise correlation', SOURCE_CG, 'Average pairwise Pearson correlation of hourly log returns over 7 days among the assets; a coherent basket moves as one. −1..1 mapped to 0–100, negatives count as 0.', weights, applied),
    ]

    const delta = prior ? round(score - prior.score, 1) : null
    const classification = classify({ score, change24h: agg.change24h, change7d: agg.change7d, delta })
    const narrativeAssets: NarrativeAsset[] = def.assets
      .map((a) => {
        const m = byId.get(a.id)
        if (!m) return null
        const f = flows?.[a.id]
        const asset: NarrativeAsset = {
          id: a.id,
          symbol: a.symbol,
          name: a.name,
          image: m.image,
          perp: a.perp,
          price: m.price,
          marketCap: m.marketCap,
          volume24h: m.volume24h,
          change1h: m.change1h,
          change24h: m.change24h,
          change7d: m.change7d,
          change30d: m.change30d,
          weight: totalCap > 0 ? m.marketCap / totalCap : 0,
          spark: downsample(m.sparkline7d, 24),
          trending: trendingIds.has(a.id),
          tvl: f && f.tvl > 0 ? round(f.tvl, 0) : null,
        }
        return asset
      })
      .filter((a): a is NarrativeAsset => a !== null)
      .sort((a, b) => b.marketCap - a.marketCap)

    return {
      id: def.id,
      name: def.name,
      description: def.description,
      score,
      previousScore: prior ? round(prior.score, 1) : null,
      delta,
      classification,
      components,
      marketCap: agg.marketCap,
      volume24h: agg.volume24h,
      turnover,
      change1h: agg.change1h,
      change24h: agg.change24h,
      change7d: agg.change7d,
      change30d: agg.change30d,
      assetCount: assets.length,
      perpCount: perps.length,
      dominance: narrativeAssets[0]?.weight ?? 0,
      volatility7d: volatilityOf(index7d),
      cohesion: cohesion === null ? null : round(cohesion, 3),
      index7d,
      assets: narrativeAssets,
      category: def.source.kind === 'coingecko-category' ? (categoryById.get(def.source.category) ?? null) : null,
      trendingHits,
      perpVolume24h: perpVolume,
      perpOpenInterestUsd: perpOi,
      tvlUsd: round(tvl.tvl, 0),
      tvlChange24hUsd: round(tvl.tvl - tvl.prior, 0),
      tvlCoverage: tvl.coverage,
      tvlSources: tvl.names,
      volumeBalance: moneyFlowRaw(assets),
    }
  })

  narratives.sort((a, b) => b.score - a.score)
  return { narratives, universe }
}

/**
 * Volume-weighted direction of 24h moves across the assets, −1..1: a price-volume balance (the volume traded
 * in rising assets against the volume traded in falling ones). Shown beside the measured TVL flow, not scored.
 */
export function moneyFlowRaw(assets: AssetMarket[]): number | null {
  let vol = 0
  let signed = 0
  for (const a of assets) {
    if (a.change24h === null || !Number.isFinite(a.change24h) || a.volume24h <= 0) continue
    vol += a.volume24h
    signed += Math.tanh(a.change24h / 3) * a.volume24h
  }
  return vol > 0 ? round(signed / vol, 4) : null
}

export function momentumRaw(change24h: number | null, change7d: number | null): number | null {
  if (change24h === null && change7d === null) return null
  return 0.6 * (change24h ?? 0) + 0.4 * ((change7d ?? 0) / 3)
}
