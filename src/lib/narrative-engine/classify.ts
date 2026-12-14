import type { Classification } from './types'

export interface ClassifyInput {
  score: number
  change24h: number | null
  change7d: number | null
  /** Score change against the earlier stored reading, when known. */
  delta: number | null
}

/**
 * Five states, read from the score level and its direction. The direction comes from the stored score
 * history when there is one and from the price horizons otherwise (a 24-hour move above the weekly pace means
 * the narrative is accelerating). The rules are deliberately simple so they can be printed next to the result.
 */
export function classify(input: ClassifyInput): Classification {
  const r24 = input.change24h ?? 0
  const r7 = input.change7d ?? 0
  const dailyPace = r7 / 7
  const rising = input.delta !== null ? input.delta >= 2 : r24 > 0 && r24 > dailyPace
  const falling = input.delta !== null ? input.delta <= -2 : r24 < 0 && r24 < dailyPace
  if (input.score >= 70 && r24 > -3) return 'STRONG'
  if (input.score >= 55 && rising && r24 > 0) return 'ACCELERATING'
  if (input.score < 35 && (falling || r24 < 0)) return 'DECLINING'
  if (r24 < -4 && r7 < 0) return 'DECLINING'
  if (falling || r24 < 0) return 'WEAKENING'
  return 'EMERGING'
}

export const CLASSIFICATION_NOTES: Record<Classification, string> = {
  STRONG: 'Score at or above 70 with the 24h return not worse than −3%.',
  ACCELERATING: 'Score at or above 55 and rising faster than its weekly pace.',
  EMERGING: 'Positive or flat direction below the strong band.',
  WEAKENING: 'Negative direction or a falling score.',
  DECLINING: 'Score below 35 with a negative direction, or a sharp 24h fall inside a negative week.',
}
