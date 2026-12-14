import { logReturns, pearson, round } from './math'
import type { NarrativeScore } from './types'

export interface CorrelationMatrix {
  ids: string[]
  names: string[]
  /** matrix[i][j] in −1..1; null where a pair had too little data. */
  matrix: (number | null)[][]
}

/** Pairwise correlation of hourly returns between narrative indices over the last 7 days. */
export function correlationMatrix(narratives: NarrativeScore[]): CorrelationMatrix {
  const usable = narratives.filter((n) => n.index7d.length >= 48)
  const n = usable.length ? Math.min(...usable.map((x) => x.index7d.length)) : 0
  const returns = usable.map((x) => logReturns(x.index7d.slice(x.index7d.length - n)))
  const matrix = usable.map((_, i) => usable.map((__, j) => (i === j ? 1 : pearson(returns[i] as number[], returns[j] as number[]))))
  return { ids: usable.map((x) => x.id), names: usable.map((x) => x.name), matrix: matrix.map((row) => row.map((v) => (v === null ? null : round(v, 3)))) }
}

export interface PairNote {
  a: string
  b: string
  value: number
}

/** The strongest and weakest pairs, for the summary line under the matrix. */
export function notablePairs(m: CorrelationMatrix, count = 3): { highest: PairNote[]; lowest: PairNote[] } {
  const pairs: PairNote[] = []
  for (let i = 0; i < m.ids.length; i += 1) {
    for (let j = i + 1; j < m.ids.length; j += 1) {
      const v = m.matrix[i]?.[j]
      if (v !== null && v !== undefined) pairs.push({ a: m.names[i] as string, b: m.names[j] as string, value: v })
    }
  }
  pairs.sort((x, y) => y.value - x.value)
  return { highest: pairs.slice(0, count), lowest: pairs.slice(-count).reverse() }
}
