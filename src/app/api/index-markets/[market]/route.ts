import { getIndexMarket } from '@/lib/index-markets/service'
import { clientKey, rateLimit } from '@/lib/server/ratelimit'
import { fail, ok } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** One index market in full: composition, rebalance history, funding history, statistics and risk figures. */
export async function GET(request: Request, { params }: { params: Promise<{ market: string }> }) {
  const limit = rateLimit(`idx:${clientKey(request)}`, 90)
  if (!limit.ok) return fail(429, 'too many requests', { retryAfter: limit.retryAfter })
  const { market } = await params
  if (!/^[a-z0-9-]{2,40}$/.test(market)) return fail(400, 'market: a lowercase slug')
  try {
    const result = await getIndexMarket(market)
    if (!result) return fail(404, `no index market "${market}"`)
    return ok(result, { sMaxAge: 10, swr: 60 })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'index market unavailable')
  }
}
