import { getDailyHistory } from '@/lib/market-data/history'
import { definitionOf, getSnapshot } from '@/lib/market-data/snapshot'
import { parseWeights } from '@/lib/narrative-engine/weights'
import { fail, ok } from '@/lib/server/respond'
import { signalHistoryOf } from '@/lib/server/signals'

export const dynamic = 'force-dynamic'

/** One narrative with its 90-day daily index and asset histories. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const def = definitionOf(id)
  if (!def) return fail(404, 'unknown narrative')
  try {
    const url = new URL(request.url)
    const days = Math.min(365, Math.max(7, Number(url.searchParams.get('days') ?? 90) || 90))
    const [snapshot, history, signals] = await Promise.all([getSnapshot(parseWeights(url.searchParams.get('w'))), getDailyHistory(def.assets.map((a) => a.id), days), signalHistoryOf(id)])
    const narrative = snapshot.narratives.find((n) => n.id === id)
    if (!narrative) return fail(404, 'narrative not scored')
    return ok({ narrative, history: history.series, historyAt: history.at, historyState: history.state, historyNote: history.note, signals, snapshotAt: snapshot.dataAsOf, sample: snapshot.sample, sources: snapshot.sources, rank: snapshot.narratives.findIndex((n) => n.id === id) + 1, total: snapshot.narratives.length }, { sMaxAge: 120, swr: 900 })
  } catch (error) {
    return fail(503, error instanceof Error ? error.message : 'narrative unavailable')
  }
}
