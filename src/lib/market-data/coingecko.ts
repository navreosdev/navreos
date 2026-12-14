import 'server-only'

import { z } from 'zod'

import type { AssetMarket, CategoryStat, TrendingSnapshot } from './types'

/**
 * CoinGecko reads. The public API answers without a key at roughly ten calls a minute from one address, so
 * every call goes through one paced queue and the snapshot asks for the whole asset universe in one or two
 * requests (/coins/markets?ids=…) rather than once per narrative. A Demo key (free) raises the limit.
 */
const PLAN = process.env.COINGECKO_API_PLAN === 'pro' ? 'pro' : 'demo'
const KEY = process.env.COINGECKO_API_KEY?.trim() ?? ''
const BASE = PLAN === 'pro' && KEY ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3'
const GAP_MS = KEY ? 700 : 2400

export const COINGECKO_CONFIGURED = KEY !== ''
export const COINGECKO_LABEL = KEY ? `CoinGecko (${PLAN} key)` : 'CoinGecko public API'

export class RateLimited extends Error {
  constructor(readonly retryAfterMs: number) {
    super('CoinGecko is rate limiting this address')
    this.name = 'RateLimited'
  }
}

let chain: Promise<unknown> = Promise.resolve()
let lastCall = 0
let blockedUntil = 0

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function paced<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const task = chain.then(async () => {
    const now = Date.now()
    if (blockedUntil > now) throw new RateLimited(blockedUntil - now)
    const gap = GAP_MS - (now - lastCall)
    if (gap > 0) await sleep(gap)
    lastCall = Date.now()
    const headers: Record<string, string> = { accept: 'application/json' }
    if (KEY) headers[PLAN === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = KEY
    const res = await fetch(`${BASE}${path}`, { headers, cache: 'no-store', signal: AbortSignal.timeout(20_000) })
    if (res.status === 429) {
      const retry = Number(res.headers.get('retry-after') || 60) * 1000
      blockedUntil = Date.now() + retry
      throw new RateLimited(retry)
    }
    if (!res.ok) throw new Error(`CoinGecko answered ${res.status} for ${path.split('?')[0]}`)
    const json: unknown = await res.json()
    const parsed = schema.safeParse(json)
    if (!parsed.success) throw new Error(`CoinGecko returned an unexpected shape for ${path.split('?')[0]}`)
    return parsed.data
  })
  chain = task.catch(() => {})
  return task
}

const num = z.number().nullable().optional()

const marketRow = z.object({
  id: z.string(),
  symbol: z.string(),
  name: z.string(),
  image: z.string().nullable().optional(),
  current_price: z.number().nullable(),
  market_cap: z.number().nullable(),
  market_cap_rank: z.number().nullable().optional(),
  total_volume: z.number().nullable(),
  high_24h: num,
  low_24h: num,
  price_change_percentage_1h_in_currency: num,
  price_change_percentage_24h_in_currency: num,
  price_change_percentage_7d_in_currency: num,
  price_change_percentage_30d_in_currency: num,
  ath: num,
  ath_change_percentage: num,
  last_updated: z.string().nullable().optional(),
  sparkline_in_7d: z.object({ price: z.array(z.number().nullable()) }).nullable().optional(),
})

const categoryRow = z.object({ id: z.string(), name: z.string(), market_cap: z.number().nullable().optional(), market_cap_change_24h: z.number().nullable().optional(), volume_24h: z.number().nullable().optional(), top_3_coins_id: z.array(z.string()).optional() })

const trendingShape = z.object({
  coins: z.array(z.object({ item: z.object({ id: z.string() }) })).optional(),
  categories: z.array(z.object({ name: z.string() })).optional(),
})

function toAsset(row: z.infer<typeof marketRow>): AssetMarket | null {
  if (row.current_price === null || row.current_price <= 0) return null
  return {
    id: row.id,
    symbol: row.symbol.toUpperCase(),
    name: row.name,
    image: row.image ?? null,
    price: row.current_price,
    marketCap: row.market_cap ?? 0,
    marketCapRank: row.market_cap_rank ?? null,
    volume24h: row.total_volume ?? 0,
    change1h: row.price_change_percentage_1h_in_currency ?? null,
    change24h: row.price_change_percentage_24h_in_currency ?? null,
    change7d: row.price_change_percentage_7d_in_currency ?? null,
    change30d: row.price_change_percentage_30d_in_currency ?? null,
    sparkline7d: (row.sparkline_in_7d?.price ?? []).filter((p): p is number => typeof p === 'number' && p > 0),
    high24h: row.high_24h ?? null,
    low24h: row.low_24h ?? null,
    ath: row.ath ?? null,
    athChangePct: row.ath_change_percentage ?? null,
    lastUpdated: row.last_updated ?? '',
  }
}

/** Parses raw /coins/markets rows (live or recorded sample) into assets, dropping rows without a price. */
export function marketRowsToAssets(raw: unknown): AssetMarket[] {
  const rows = z.array(marketRow).safeParse(raw)
  if (!rows.success) throw new Error('market rows have an unexpected shape')
  return rows.data.map(toAsset).filter((a): a is AssetMarket => a !== null)
}

export function categoryRowsToStats(raw: unknown): CategoryStat[] {
  const rows = z.array(categoryRow).safeParse(raw)
  if (!rows.success) throw new Error('category rows have an unexpected shape')
  return rows.data.map((r) => ({ id: r.id, name: r.name, marketCap: r.market_cap ?? null, marketCapChange24h: r.market_cap_change_24h ?? null, volume24h: r.volume_24h ?? null, top3: r.top_3_coins_id ?? [] }))
}

export function trendingToSnapshot(raw: unknown): TrendingSnapshot {
  const t = trendingShape.parse(raw)
  return { coinIds: (t.coins ?? []).map((c) => c.item.id), categoryNames: (t.categories ?? []).map((c) => c.name) }
}

/** Market rows for a fixed list of ids, in chunks of 250 (the endpoint's page size). */
export async function fetchMarkets(ids: string[]): Promise<AssetMarket[]> {
  const out: AssetMarket[] = []
  for (let i = 0; i < ids.length; i += 250) {
    const chunk = ids.slice(i, i + 250)
    const rows = await paced(`/coins/markets?vs_currency=usd&ids=${encodeURIComponent(chunk.join(','))}&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h,7d,30d`, z.array(marketRow))
    for (const row of rows) {
      const asset = toAsset(row)
      if (asset) out.push(asset)
    }
  }
  return out
}

export async function fetchCategories(): Promise<CategoryStat[]> {
  const rows = await paced('/coins/categories?order=market_cap_desc', z.array(categoryRow))
  return rows.map((r) => ({ id: r.id, name: r.name, marketCap: r.market_cap ?? null, marketCapChange24h: r.market_cap_change_24h ?? null, volume24h: r.volume_24h ?? null, top3: r.top_3_coins_id ?? [] }))
}

/** What people are searching for on CoinGecko right now: the attention component of the score. */
export async function fetchTrending(): Promise<TrendingSnapshot> {
  const t = await paced('/search/trending', trendingShape)
  return { coinIds: (t.coins ?? []).map((c) => c.item.id), categoryNames: (t.categories ?? []).map((c) => c.name) }
}
