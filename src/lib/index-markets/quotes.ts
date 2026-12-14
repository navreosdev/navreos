import type { AssetMarket, PerpMarket } from '@/lib/market-data/types'
import { PERP_ALIAS } from '@/lib/market-data/pacifica/types'

import type { ConstituentQuote, Freshness } from './types'

/**
 * ORACLE LAYER of the index: one validated price per constituent. A constituent with a Pacifica perpetual
 * takes the venue mark when it is fresh (the venue streams every few seconds); otherwise the CoinGecko price
 * of the market snapshot, with its own timestamp: stale after five minutes, aged after an hour (some tokenised
 * assets are priced once a day), refused after a day. A constituent with no acceptable price keeps its last
 * recorded price for up to an hour and is marked carried. Nothing is interpolated or invented, and the index
 * freshness tells what share of weight rests on which kind of price: aged and carried prices count alike.
 */
export const FRESH_PACIFICA_MS = 120_000
export const STALE_COINGECKO_MS = 5 * 60_000
export const AGED_COINGECKO_MS = 60 * 60_000
export const MAX_COINGECKO_MS = 24 * 3_600_000
export const MAX_CARRY_MS = 60 * 60_000
/** Carried weight above this makes the index degraded; above HALT it is halted (no new risk may be opened on it). */
export const DEGRADED_CARRIED_WEIGHT = 0.1
export const HALT_CARRIED_WEIGHT = 0.25

export interface QuoteInput {
  ids: string[]
  assets: Map<string, AssetMarket>
  perps: Map<string, PerpMarket>
  /** Venue symbol per asset id, when the asset has a perpetual market. */
  perpOf: Record<string, string | null>
  /** Last recorded price per id, for carry-forward. */
  carried: Record<string, { price: number; at: number }>
  now: number
  sample: boolean
}

/** Venue marks of 1000-lot markets (kBONK) are per thousand units of the asset. */
export function venuePrice(symbol: string, mark: number): number {
  return PERP_ALIAS[symbol] && symbol.startsWith('k') ? mark / 1000 : mark
}

export function quoteConstituents(input: QuoteInput): { quotes: Record<string, ConstituentQuote>; missing: string[] } {
  const quotes: Record<string, ConstituentQuote> = {}
  const missing: string[] = []
  for (const id of input.ids) {
    const venueSymbol = input.perpOf[id]
    const perp = venueSymbol ? input.perps.get(venueSymbol) : undefined
    const asset = input.assets.get(id)
    if (input.sample) {
      if (asset && asset.price > 0) quotes[id] = { id, price: asset.price, at: Date.parse(asset.lastUpdated) || input.now, source: 'sample', stale: true }
      else missing.push(id)
      continue
    }
    if (perp && perp.mark > 0 && input.now - perp.timestamp <= FRESH_PACIFICA_MS) {
      quotes[id] = { id, price: venuePrice(venueSymbol as string, perp.mark), at: perp.timestamp, source: 'pacifica', stale: false }
      continue
    }
    const cgAt = asset ? Date.parse(asset.lastUpdated) : NaN
    if (asset && asset.price > 0 && Number.isFinite(cgAt) && input.now - cgAt <= MAX_COINGECKO_MS) {
      quotes[id] = { id, price: asset.price, at: cgAt, source: 'coingecko', stale: input.now - cgAt > STALE_COINGECKO_MS, aged: input.now - cgAt > AGED_COINGECKO_MS }
      continue
    }
    const last = input.carried[id]
    if (last && last.price > 0 && input.now - last.at <= MAX_CARRY_MS) {
      quotes[id] = { id, price: last.price, at: last.at, source: 'carried', stale: true }
      continue
    }
    missing.push(id)
  }
  return { quotes, missing }
}

export interface FreshnessReport {
  freshness: Freshness
  /** The oldest timestamp among the prices used (ms). */
  asOf: number
  staleWeight: number
  carriedWeight: number
  notes: string[]
}

/** How much of the index weight rests on fresh, stale or carried prices, and what that makes the index. */
export function indexFreshness(quotes: Record<string, ConstituentQuote>, weights: Record<string, number>, missing: string[], sample: boolean, now: number): FreshnessReport {
  const notes: string[] = []
  let asOf = now
  let staleWeight = 0
  let carriedWeight = 0
  let missingWeight = 0
  for (const [id, w] of Object.entries(weights)) {
    const q = quotes[id]
    if (!q) {
      missingWeight += w
      continue
    }
    asOf = Math.min(asOf, q.at)
    if (q.source === 'carried' || q.aged) carriedWeight += w
    else if (q.stale) staleWeight += w
  }
  if (sample) {
    notes.push('prices come from the recorded sample dataset; the index is not live')
    return { freshness: 'sample', asOf, staleWeight, carriedWeight, notes }
  }
  if (missing.length || missingWeight > 0) notes.push(`no price for ${missing.join(', ') || 'a constituent'}: the index is halted`)
  if (carriedWeight > 0) notes.push(`${(carriedWeight * 100).toFixed(1)}% of weight on prices older than an hour (carried or aged)`)
  if (staleWeight > 0) notes.push(`${(staleWeight * 100).toFixed(1)}% of weight on prices older than ${STALE_COINGECKO_MS / 60_000} minutes`)
  const freshness: Freshness = missing.length || missingWeight > 0 || carriedWeight > HALT_CARRIED_WEIGHT ? 'halted' : carriedWeight > DEGRADED_CARRIED_WEIGHT ? 'degraded' : staleWeight > 0 || carriedWeight > 0 ? 'stale' : 'live'
  return { freshness, asOf, staleWeight, carriedWeight, notes }
}

export const pricesOf = (quotes: Record<string, ConstituentQuote>): Record<string, number> => Object.fromEntries(Object.values(quotes).map((q) => [q.id, q.price]))
