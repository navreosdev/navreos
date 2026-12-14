import { z } from 'zod'

import { answer, engineStatus, spentTodayUsd } from '@/lib/ai/engine'
import { getSnapshot } from '@/lib/market-data/snapshot'
import { parseWeights } from '@/lib/narrative-engine/weights'
import { fail, noStore } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'

const body = z.object({
  question: z.string().trim().min(1).max(1200),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(6000) })).max(16).optional(),
  weights: z.string().max(40).optional(),
})

/* per-address pacing: a few questions a minute keeps a public deployment's model bill in bounds */
const hits = new Map<string, number[]>()
const LIMIT = 8
function limited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000)
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5000) hits.clear()
  return recent.length > LIMIT
}

/** GET: which engine is answering and what it has spent today (null when the ledger could not be read). */
export async function GET() {
  const status = engineStatus()
  const spent = await spentTodayUsd()
  return noStore({ ...status, spentTodayUsd: spent === null ? null : Math.round(spent * 10000) / 10000 })
}

/** POST { question, history? }: an answer grounded in the current snapshot. */
export async function POST(request: Request) {
  let parsed: z.infer<typeof body>
  try {
    parsed = body.parse(await request.json())
  } catch {
    return fail(400, 'question required (1–1200 characters)')
  }
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  if (limited(ip, Date.now())) return fail(429, 'slow down: eight questions a minute')
  try {
    const snapshot = await getSnapshot(parseWeights(parsed.weights))
    const result = await answer(parsed.question, parsed.history ?? [], snapshot)
    return noStore(result)
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'the agent could not answer')
  }
}
