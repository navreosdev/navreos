import { fetchSolanaStatus, fetchWalletBalances } from '@/lib/market-data/solana'
import { cached } from '@/lib/server/cache'
import { clientKey, rateLimit } from '@/lib/server/ratelimit'
import { fail, ok } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/**
 * Solana reads through the configured RPC. Without parameters: network status (slot, epoch, TPS, version).
 * With ?address=: the SOL and USDC balances of that wallet, for the collateral line of the index ticket.
 */
export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get('address')
  if (address !== null) {
    if (!ADDRESS.test(address)) return fail(400, 'address: a base58 Solana public key')
    const limit = rateLimit(`sol:${clientKey(request)}`, 30)
    if (!limit.ok) return fail(429, 'too many requests', { retryAfter: limit.retryAfter })
    try {
      const r = await cached(`solana:balances:${address}`, 10_000, () => fetchWalletBalances(address), 60_000)
      return ok({ ...r.value, stale: r.stale, error: r.error }, { sMaxAge: 5, swr: 30 })
    } catch (error) {
      return fail(503, error instanceof Error ? error.message : 'rpc unavailable')
    }
  }
  try {
    const r = await cached('solana:status', 8_000, fetchSolanaStatus, 120_000)
    return ok({ ...r.value, stale: r.stale, error: r.error }, { sMaxAge: 5, swr: 30 })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'rpc unavailable')
  }
}
