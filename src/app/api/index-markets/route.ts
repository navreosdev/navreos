import { getIndexMarkets } from '@/lib/index-markets/service'
import { clientKey, rateLimit } from '@/lib/server/ratelimit'
import { fail, ok } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Every index market with its current mark, 24h figures, funding and narrative strength. Reading it advances the engine. */
export async function GET(request: Request) {
  const limit = rateLimit(`idx:${clientKey(request)}`, 90)
  if (!limit.ok) return fail(429, 'too many requests', { retryAfter: limit.retryAfter })
  try {
    return ok(await getIndexMarkets(), { sMaxAge: 10, swr: 60 })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'index markets unavailable')
  }
}
