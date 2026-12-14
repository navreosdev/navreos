import 'server-only'

/**
 * The agent's daily spending through the Vercel AI Gateway, measured from the gateway's own ledger instead of
 * estimated from token counts. `GET /v1/credits` answers `{ balance, total_used }` for the team's balance;
 * what this project spent today is `total_used` now minus the first reading of the UTC day. That baseline
 * lives in the shared Blob store when one is configured (so every instance and region agrees on it) and in
 * this instance otherwise. The balance is shared by every project on the team, so another project's spending
 * shortens this one's day; that is the conservative direction. A ledger that cannot be read counts as spent:
 * the model path pauses and LIMITED ANALYSIS MODE answers.
 */
const CREDITS_URL = 'https://ai-gateway.vercel.sh/v1/credits'
const BLOB_PATH = 'budget/gateway-baseline.json'

interface Baseline {
  day: string
  totalUsed: number
}

let instanceBaseline: Baseline | null = null
let cache: { at: number; spent: number } | null = null

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10)

async function readCredits(token: string): Promise<number> {
  const res = await fetch(CREDITS_URL, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(8_000) })
  if (!res.ok) throw new Error(`gateway credits answered ${res.status}`)
  const json = (await res.json()) as { total_used?: string | number }
  const used = Number(json.total_used)
  if (!Number.isFinite(used)) throw new Error('gateway credits: no total_used')
  return used
}

async function readBaseline(): Promise<Baseline | null> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return instanceBaseline
  const { get } = await import('@vercel/blob')
  const result = await get(BLOB_PATH, { access: 'private' })
  if (!result || result.statusCode !== 200 || !result.stream) return null
  const parsed = JSON.parse(await new Response(result.stream).text()) as Partial<Baseline>
  return typeof parsed.day === 'string' && typeof parsed.totalUsed === 'number' ? { day: parsed.day, totalUsed: parsed.totalUsed } : null
}

async function writeBaseline(b: Baseline): Promise<void> {
  instanceBaseline = b
  if (!process.env.BLOB_READ_WRITE_TOKEN) return
  const { put } = await import('@vercel/blob')
  await put(BLOB_PATH, JSON.stringify(b), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' })
}

/**
 * USD spent through the gateway since the first reading of today (UTC). Cached for 20 seconds per instance so
 * a burst of questions costs one ledger read. Throws when the ledger cannot be read.
 */
export async function gatewaySpentToday(token: string, now = Date.now()): Promise<number> {
  if (cache && now - cache.at < 20_000) return cache.spent
  const [used, stored] = await Promise.all([readCredits(token), readBaseline().catch(() => instanceBaseline)])
  const day = dayOf(now)
  let baseline = stored && stored.day === day ? stored : null
  if (!baseline) {
    baseline = { day, totalUsed: used }
    await writeBaseline(baseline).catch(() => undefined)
  }
  const spent = Math.max(0, used - baseline.totalUsed)
  cache = { at: now, spent }
  return spent
}

/** Adds this instance's just-measured cost so the next check does not wait for the ledger to catch up. */
export function noteGatewaySpend(usd: number): void {
  if (cache) cache = { ...cache, spent: cache.spent + usd }
}
