import { getIndexCandles } from '@/lib/index-markets/service'
import { isInterval } from '@/lib/index-markets/types'
import { clientKey, rateLimit } from '@/lib/server/ratelimit'
import { fail, ok } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** OHLC candles of an index: ?interval=1m|5m|15m|1h|4h|1d|1w. Engine-recorded candles first, provider-derived history behind them, each labelled. */
export async function GET(request: Request, { params }: { params: Promise<{ market: string }> }) {
  const limit = rateLimit(`idx:${clientKey(request)}`, 90)
  if (!limit.ok) return fail(429, 'too many requests', { retryAfter: limit.retryAfter })
  const { market } = await params
  const interval = new URL(request.url).searchParams.get('interval') ?? '1h'
  if (!/^[a-z0-9-]{2,40}$/.test(market)) return fail(400, 'market: a lowercase slug')
  if (!isInterval(interval)) return fail(400, 'interval: one of 1m 5m 15m 1h 4h 1d 1w')
  try {
    const result = await getIndexCandles(market, interval)
    if (!result) return fail(404, `no index market "${market}"`)
    return ok(result, { sMaxAge: 20, swr: 120 })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'candles unavailable')
  }
}
