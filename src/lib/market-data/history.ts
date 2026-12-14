import 'server-only'

import sampleHistory from '@/data/sample/history.json'
import { cached } from '@/lib/server/cache'

import { fetchDailyHistory, type DailyPoint } from './defillama'

export interface HistoryResult {
  series: Record<string, DailyPoint[]>
  at: number
  state: 'live' | 'stale' | 'sample'
  note: string | null
}

const SAMPLE = sampleHistory as { recordedAt: string; days: number; data: Record<string, DailyPoint[]> }

/** Daily closes for a set of CoinGecko ids, cached an hour per request set, with the recorded sample as the fallback. */
export async function getDailyHistory(ids: string[], days: number): Promise<HistoryResult> {
  const unique = [...new Set(ids)].sort()
  const key = `llama:${days}:${unique.join(',')}`
  try {
    const r = await cached(key, 3_600_000, () => fetchDailyHistory(unique, days), 24 * 3_600_000)
    return { series: r.value, at: r.at, state: r.stale ? 'stale' : 'live', note: r.stale && r.error ? `Last refresh failed: ${r.error}` : null }
  } catch (error) {
    const series: Record<string, DailyPoint[]> = {}
    for (const id of unique) if (SAMPLE.data[id]) series[id] = SAMPLE.data[id].slice(-days)
    return { series, at: Date.parse(SAMPLE.recordedAt), state: 'sample', note: `DefiLlama could not be read (${error instanceof Error ? error.message : 'error'}); showing the recorded sample history.` }
  }
}
