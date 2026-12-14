import { getDailyHistory } from '@/lib/market-data/history'
import { UNIVERSE_IDS } from '@/lib/market-data/snapshot'
import { fail, ok } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'

/** Daily price history for assets of the universe: ?ids=a,b,c&days=90. Used by the Index Forge backtests. */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const ids = (url.searchParams.get('ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const days = Math.min(365, Math.max(7, Number(url.searchParams.get('days') ?? 90) || 90))
  if (ids.length === 0 || ids.length > 40) return fail(400, 'ids: between 1 and 40 asset ids')
  const known = new Set(UNIVERSE_IDS)
  const unknown = ids.filter((id) => !known.has(id))
  if (unknown.length) return fail(400, `unknown asset ids: ${unknown.join(', ')}`)
  try {
    const h = await getDailyHistory(ids, days)
    return ok({ series: h.series, at: h.at, state: h.state, note: h.note, days }, { sMaxAge: 300, swr: 3600 })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'history unavailable')
  }
}
