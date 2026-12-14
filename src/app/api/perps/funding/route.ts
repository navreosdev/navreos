import { fetchFundingHistory } from '@/lib/market-data/pacifica/server'
import { cached } from '@/lib/server/cache'
import { fail, ok } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'

/** Hourly funding history for one market: ?symbol=SOL&limit=72 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const symbol = url.searchParams.get('symbol') ?? ''
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') ?? 72) || 72))
  if (!/^[A-Za-z0-9]{1,16}$/.test(symbol)) return fail(400, 'symbol required')
  try {
    const r = await cached(`pacifica:funding:${symbol}:${limit}`, 300_000, () => fetchFundingHistory(symbol, limit))
    return ok({ symbol, rows: r.value.map((row) => ({ at: row.created_at, rate: Number(row.funding_rate), next: row.next_funding_rate ? Number(row.next_funding_rate) : null, oracle: row.oracle_price ? Number(row.oracle_price) : null })).sort((a, b) => a.at - b.at), at: r.at, stale: r.stale }, { sMaxAge: 120, swr: 600 })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'funding unavailable')
  }
}
