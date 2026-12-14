import type { DailyPoint } from '@/lib/market-data/defillama'

import { round } from './math'

/**
 * A daily narrative index over a longer window than the 7-day sparklines allow: each asset's daily closes
 * normalised to 100 on the first common day and combined at the weights given (the narrative's current
 * cap weights). It is a backward projection at today's weights, printed as such.
 */
export function dailyNarrativeIndex(assets: { id: string; weight: number }[], history: Record<string, DailyPoint[]>): { points: { time: number; value: number }[]; used: number; skipped: string[] } {
  const DAY = 86_400
  const perId = new Map<string, Map<number, number>>()
  const skipped: string[] = []
  for (const a of assets) {
    const rows = history[a.id]
    if (!rows || rows.length < 2) {
      skipped.push(a.id)
      continue
    }
    const m = new Map<number, number>()
    for (const r of rows) if (r.p > 0) m.set(Math.floor(r.t / DAY) * DAY, r.p)
    perId.set(a.id, m)
  }
  const used = assets.filter((a) => perId.has(a.id))
  if (used.length === 0) return { points: [], used: 0, skipped }
  let days: number[] | null = null
  for (const a of used) {
    const keys = [...(perId.get(a.id) as Map<number, number>).keys()]
    days = days === null ? keys : days.filter((d) => (perId.get(a.id) as Map<number, number>).has(d))
  }
  const sorted = (days ?? []).sort((x, y) => x - y)
  if (sorted.length < 2) return { points: [], used: used.length, skipped }
  const totalW = used.reduce((s, a) => s + Math.max(0, a.weight), 0) || used.length
  const first = sorted[0] as number
  const points = sorted.map((t) => {
    let v = 0
    for (const a of used) {
      const m = perId.get(a.id) as Map<number, number>
      const w = totalW === used.length ? 1 : Math.max(0, a.weight)
      v += (w / totalW) * ((m.get(t) as number) / (m.get(first) as number)) * 100
    }
    return { time: t, value: round(v, 3) }
  })
  return { points, used: used.length, skipped }
}
