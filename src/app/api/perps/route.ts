import { loadPerps } from '@/lib/market-data/snapshot'
import { fail, ok } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'

/** Pacifica crypto perpetual markets with marks, funding, open interest and 24h volume. */
export async function GET() {
  try {
    const perps = await loadPerps()
    return ok({ markets: perps.value, at: perps.at, state: perps.state, note: perps.note }, { sMaxAge: 10, swr: 60 })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'markets unavailable')
  }
}
