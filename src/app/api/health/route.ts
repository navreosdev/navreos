import { engineStatus } from '@/lib/ai/engine'
import { EXECUTION_MODE, SITE } from '@/config/site'
import { LINKS, TOKEN, tokenState } from '@/config/token'
import { COINGECKO_CONFIGURED, COINGECKO_LABEL } from '@/lib/market-data/coingecko'
import { getSnapshot, MAPPING_GENERATED_AT, UNIVERSE_IDS } from '@/lib/market-data/snapshot'
import { SOLANA_RPC_LABEL } from '@/lib/market-data/solana'
import { signalBackend, signalStoreLabel } from '@/lib/server/signals'
import { noStore } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'

/** What this deployment is running on: data sources, engines, execution mode, token record. Nothing secret. */
export async function GET() {
  const snapshot = await getSnapshot().catch(() => null)
  return noStore({
    name: SITE.name,
    version: SITE.version,
    at: Date.now(),
    data: { universe: UNIVERSE_IDS.length, mappingGeneratedAt: MAPPING_GENERATED_AT, coingecko: { label: COINGECKO_LABEL, keyed: COINGECKO_CONFIGURED }, sources: snapshot?.sources ?? null, sample: snapshot?.sample ?? null, dataAsOf: snapshot?.dataAsOf ?? null },
    solana: { rpc: SOLANA_RPC_LABEL, network: process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? 'mainnet-beta' },
    execution: { mode: EXECUTION_MODE, liveAvailable: EXECUTION_MODE === 'pacifica', venue: EXECUTION_MODE === 'pacifica' ? 'Paper trading by default; LIVE Pacifica (wallet-signed) offered in the ticket' : 'Paper trading only (browser-local, virtual)' },
    ai: engineStatus(),
    signals: { backend: signalBackend(), label: signalStoreLabel() },
    token: { symbol: TOKEN.symbol, address: TOKEN.address, state: tokenState(), network: TOKEN.network, updatedAt: TOKEN.updatedAt },
    links: LINKS,
  })
}
