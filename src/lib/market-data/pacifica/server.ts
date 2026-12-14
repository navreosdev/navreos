import 'server-only'

import { z } from 'zod'

import { VENUES } from '@/config/site'

import type { PerpMarket } from '../types'
import { baseOf, envelope, fundingRowSchema, infoRowSchema, priceRowSchema, rowsOf, type FundingRow } from './types'

/**
 * Server-side Pacifica reads: the two cheap, market-wide calls (/info and /info/prices cost one credit each)
 * that every visitor needs. Per-market candles, books and trades are read by the browser with its own
 * rate-limit allowance (see ./client.ts).
 */
async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const res = await fetch(`${VENUES.pacifica.apiUrl}${path}`, { headers: { accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`Pacifica answered ${res.status} for ${path.split('?')[0]}`)
  const env = envelope.safeParse(await res.json())
  if (!env.success || env.data.success === false) throw new Error(`Pacifica refused ${path.split('?')[0]}${env.success && env.data.error ? `: ${env.data.error}` : ''}`)
  const parsed = schema.safeParse(env.data.data)
  if (!parsed.success) throw new Error(`Pacifica returned an unexpected shape for ${path.split('?')[0]}`)
  return parsed.data
}

export async function fetchPerpMarkets(): Promise<PerpMarket[]> {
  const [info, prices] = await Promise.all([get('/info', rowsOf(infoRowSchema)), get('/info/prices', rowsOf(priceRowSchema))])
  return toPerpMarkets(info, prices)
}

/** Joins raw /info and /info/prices rows (live or recorded sample) into crypto perpetual markets. */
export function toPerpMarkets(rawInfo: unknown, rawPrices: unknown): PerpMarket[] {
  const info = rowsOf(infoRowSchema).parse(rawInfo)
  const prices = rowsOf(priceRowSchema).parse(rawPrices)
  const priceBySymbol = new Map(prices.map((p) => [p.symbol, p]))
  const out: PerpMarket[] = []
  for (const row of info) {
    // Crypto perpetuals only: markets that also quote through RFQ are the venue's stock, FX and commodity list.
    if (row.instrument_type !== 'perpetual' || (row.execution_modes ?? []).length !== 1) continue
    const p = priceBySymbol.get(row.symbol)
    if (!p) continue
    const mark = Number(p.mark)
    const yesterday = Number(p.yesterday_price)
    const oi = Number(p.open_interest)
    out.push({
      symbol: row.symbol,
      base: baseOf(row.symbol),
      tickSize: Number(row.tick_size),
      lotSize: Number(row.lot_size),
      maxLeverage: row.max_leverage,
      isolatedOnly: row.isolated_only,
      minNotional: Number(row.min_order_size),
      maxNotional: Number(row.max_order_size),
      listedAt: row.created_at,
      mark,
      mid: p.mid ? Number(p.mid) : null,
      oracle: Number(p.oracle),
      funding: Number(p.funding),
      nextFunding: p.next_funding ? Number(p.next_funding) : null,
      openInterest: oi,
      openInterestUsd: oi * mark,
      volume24h: Number(p.volume_24h),
      yesterdayPrice: yesterday,
      change24h: yesterday > 0 ? ((mark - yesterday) / yesterday) * 100 : null,
      timestamp: p.timestamp,
    })
  }
  return out.sort((a, b) => b.volume24h - a.volume24h)
}

export async function fetchFundingHistory(symbol: string, limit = 72): Promise<FundingRow[]> {
  if (!/^[A-Za-z0-9]{1,16}$/.test(symbol)) throw new Error('Unknown market symbol')
  return get(`/funding_rate/history?symbol=${encodeURIComponent(symbol)}&limit=${Math.min(500, Math.max(1, limit))}`, rowsOf(fundingRowSchema))
}
