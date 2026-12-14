import 'server-only'

import { z } from 'zod'

import type { TvlFlow } from './types'

/**
 * DefiLlama (key-free): daily price history from the coins API for index backtests and the longer narrative
 * history, and value-locked figures from the main API for the capital flow component. The 7-day hourly view
 * comes with the CoinGecko market rows.
 */
export interface DailyPoint {
  /** Unix seconds at the sample. */
  t: number
  p: number
}

const shape = z.object({ coins: z.record(z.string(), z.object({ symbol: z.string().optional(), confidence: z.number().optional(), prices: z.array(z.object({ timestamp: z.number(), price: z.number() })) })) })

export type ChartPeriod = '1d' | '1h' | '15m' | '5m'

/**
 * Price points at one period for a set of CoinGecko ids: span points per coin, newest at the end. The
 * endpoint caps one call at 500 data points across all coins, so ids are chunked to fit.
 */
export async function fetchPriceChart(coingeckoIds: string[], span: number, period: ChartPeriod): Promise<Record<string, DailyPoint[]>> {
  const out: Record<string, DailyPoint[]> = {}
  const points = Math.max(2, Math.min(500, Math.round(span)))
  const CHUNK = Math.max(1, Math.floor(500 / (points + 1)))
  for (let i = 0; i < coingeckoIds.length; i += CHUNK) {
    const chunk = coingeckoIds.slice(i, i + CHUNK)
    const keys = chunk.map((id) => `coingecko:${id}`).join(',')
    const res = await fetch(`https://coins.llama.fi/chart/${encodeURIComponent(keys).replace(/%3A/g, ':').replace(/%2C/g, ',')}?span=${points}&period=${period}`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error(`DefiLlama answered ${res.status}`)
    const parsed = shape.safeParse(await res.json())
    if (!parsed.success) throw new Error('DefiLlama returned an unexpected shape')
    for (const [key, value] of Object.entries(parsed.data.coins)) {
      const id = key.replace(/^coingecko:/, '')
      out[id] = value.prices.map((p) => ({ t: p.timestamp, p: p.price })).sort((a, b) => a.t - b.t)
    }
  }
  return out
}

/** Daily closes for up to a year. */
export function fetchDailyHistory(coingeckoIds: string[], days: number): Promise<Record<string, DailyPoint[]>> {
  return fetchPriceChart(coingeckoIds, Math.max(2, Math.min(365, Math.round(days))), '1d')
}

/* ------------------------------------------------------------------ value locked (TVL) flows */

const protocolRow = z.object({
  name: z.string(),
  gecko_id: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  tvl: z.number().nullable().optional(),
  change_1d: z.number().nullable().optional(),
})
const chainRow = z.object({ name: z.string(), gecko_id: z.string().nullable().optional(), tvl: z.number().nullable().optional() })
const chainHistory = z.array(z.object({ date: z.number(), tvl: z.number() }))

const LLAMA = 'https://api.llama.fi'
/** Exchange reserves are not DeFi deposits, and the "Chain" rows duplicate what the chains call answers. */
const SKIP_CATEGORIES = new Set(['CEX', 'Chain'])

async function getJson(path: string, timeoutMs: number): Promise<unknown> {
  const res = await fetch(`${LLAMA}${path}`, { cache: 'no-store', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`DefiLlama answered ${res.status} for ${path}`)
  return res.json()
}

/** TVL flows for the given CoinGecko ids: protocols by their token, plus the chain for network tokens. */
export async function fetchTvlFlows(coingeckoIds: string[]): Promise<Record<string, TvlFlow>> {
  const wanted = new Set(coingeckoIds)
  const out: Record<string, TvlFlow> = {}
  const touch = (id: string): TvlFlow => (out[id] ??= { geckoId: id, tvl: 0, tvlPrior: 0, protocols: 0, chains: 0, names: [] })

  const [protocolsRaw, chainsRaw] = await Promise.all([getJson('/protocols', 40_000), getJson('/v2/chains', 15_000)])
  if (!Array.isArray(protocolsRaw)) throw new Error('DefiLlama protocols: unexpected shape')
  const contributions: { id: string; name: string; tvl: number }[] = []
  for (const raw of protocolsRaw) {
    const row = protocolRow.safeParse(raw)
    if (!row.success) continue
    const { gecko_id: id, tvl, change_1d: change, category, name } = row.data
    if (!id || !wanted.has(id) || category && SKIP_CATEGORIES.has(category)) continue
    if (tvl === null || tvl === undefined || !Number.isFinite(tvl) || tvl <= 0) continue
    if (change === null || change === undefined || !Number.isFinite(change) || change <= -100) continue
    const flow = touch(id)
    flow.tvl += tvl
    flow.tvlPrior += tvl / (1 + change / 100)
    flow.protocols += 1
    contributions.push({ id, name, tvl })
  }

  const chains = Array.isArray(chainsRaw) ? chainsRaw.map((c) => chainRow.safeParse(c)).filter((c) => c.success).map((c) => c.data) : []
  const ownChains = chains.filter((c) => c.gecko_id && wanted.has(c.gecko_id) && typeof c.tvl === 'number' && c.tvl > 0)
  const histories = await Promise.allSettled(ownChains.map((c) => getJson(`/v2/historicalChainTvl/${encodeURIComponent(c.name)}`, 15_000)))
  ownChains.forEach((chain, i) => {
    const h = histories[i]
    if (!h || h.status !== 'fulfilled') return
    const points = chainHistory.safeParse(h.value)
    if (!points.success || points.data.length < 2) return
    const sorted = [...points.data].sort((a, b) => a.date - b.date)
    const last = sorted[sorted.length - 1] as { date: number; tvl: number }
    const prior = sorted[sorted.length - 2] as { date: number; tvl: number }
    if (!(last.tvl > 0) || !(prior.tvl > 0)) return
    const flow = touch(chain.gecko_id as string)
    flow.tvl += last.tvl
    flow.tvlPrior += prior.tvl
    flow.chains += 1
    contributions.push({ id: chain.gecko_id as string, name: `${chain.name} (chain)`, tvl: last.tvl })
  })

  contributions.sort((a, b) => b.tvl - a.tvl)
  for (const c of contributions) {
    const flow = out[c.id]
    if (flow && flow.names.length < 3) flow.names.push(c.name)
  }
  return out
}
