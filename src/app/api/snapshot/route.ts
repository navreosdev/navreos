import { getSnapshot } from '@/lib/market-data/snapshot'
import { parseWeights } from '@/lib/narrative-engine/weights'
import { fail, ok } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'

/** The whole narrative snapshot: scores, components, assets, correlation, perpetual markets. ?w=25,20,20,15,10,10 sets weights. */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const snapshot = await getSnapshot(parseWeights(url.searchParams.get('w')))
    return ok(snapshot, { sMaxAge: 60, swr: 600 })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'snapshot unavailable')
  }
}
