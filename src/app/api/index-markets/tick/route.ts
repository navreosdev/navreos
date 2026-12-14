import { engineStatus, runTick } from '@/lib/index-markets/service'
import { fail, noStore } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Advances the index engine once: quotes, marks, due rebalances, funding readings, persistence. Called by
 * the scheduled job (and by anyone, read-only in effect) ; with CRON_SECRET set, the call must carry it.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) return fail(401, 'unauthorised')
  try {
    await runTick(true)
    return noStore({ ok: true, engine: engineStatus() })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'tick failed')
  }
}
