import type { Excluded, Methodology, Weighting } from './types'

/**
 * Weighting methodologies. Every method produces raw weights, normalises them to 100%, then applies the
 * published minimum and maximum allocation with redistribution: an asset above the maximum is held at the
 * maximum and its excess goes to the others in proportion; an asset below the minimum is lifted to it. The
 * loop repeats until nothing moves. The result always sums to 1 (to within floating point) or is empty.
 */
export interface WeightInput {
  id: string
  price: number | null
  marketCap: number | null
  volume24h: number | null
}

export interface WeightResult {
  weights: Record<string, number>
  excluded: Excluded[]
  details: string[]
}

type Rules = Pick<Methodology, 'weighting' | 'customWeights' | 'minWeight' | 'maxWeight' | 'minLiquidityUsd'>

export const WEIGHT_DECIMALS = 8

export function normalise(raw: Record<string, number>): Record<string, number> {
  const entries = Object.entries(raw).filter(([, v]) => Number.isFinite(v) && v > 0)
  const total = entries.reduce((s, [, v]) => s + v, 0)
  if (total <= 0) return {}
  return Object.fromEntries(entries.map(([k, v]) => [k, v / total]))
}

/** Rounds to WEIGHT_DECIMALS and puts the rounding residual on the largest weight so the sum is exactly 1. */
export function settle(weights: Record<string, number>): Record<string, number> {
  const ids = Object.keys(weights)
  if (ids.length === 0) return {}
  const f = 10 ** WEIGHT_DECIMALS
  const out: Record<string, number> = {}
  let sum = 0
  for (const id of ids) {
    out[id] = Math.round((weights[id] as number) * f) / f
    sum += out[id] as number
  }
  const largest = ids.reduce((a, b) => ((out[a] as number) >= (out[b] as number) ? a : b))
  out[largest] = Math.round(((out[largest] as number) + (1 - sum)) * f) / f
  return out
}

export function sumOf(weights: Record<string, number>): number {
  return Object.values(weights).reduce((s, v) => s + v, 0)
}

export function applyCaps(input: Record<string, number>, minWeight: number, maxWeight: number): { weights: Record<string, number>; notes: string[] } {
  const ids = Object.keys(input)
  const n = ids.length
  const notes: string[] = []
  if (n === 0) return { weights: {}, notes }
  let max = maxWeight
  let min = minWeight
  if (max * n < 1) {
    max = 1 / n
    notes.push(`maximum ${(maxWeight * 100).toFixed(0)}% × ${n} assets is below 100%: maximum raised to ${(max * 100).toFixed(2)}% (equal weight)`)
  }
  if (min * n > 1) {
    min = 1 / n
    notes.push(`minimum ${(minWeight * 100).toFixed(0)}% × ${n} assets exceeds 100%: minimum lowered to ${(min * 100).toFixed(2)}%`)
  }
  const fixed: Record<string, number> = {}
  let free = ids.slice()
  let weights = normalise(input)
  for (let pass = 0; pass < 64 && free.length > 0; pass += 1) {
    const remaining = 1 - Object.values(fixed).reduce((s, v) => s + v, 0)
    const freeTotal = free.reduce((s, id) => s + (weights[id] ?? 0), 0)
    const scaled: Record<string, number> = {}
    for (const id of free) scaled[id] = freeTotal > 0 ? ((weights[id] ?? 0) / freeTotal) * remaining : remaining / free.length
    let moved = false
    for (const id of free) {
      const w = scaled[id] as number
      if (w > max + 1e-12) {
        fixed[id] = max
        notes.push(`${id}: ${(w * 100).toFixed(2)}% capped at ${(max * 100).toFixed(2)}%`)
        moved = true
      } else if (w < min - 1e-12) {
        fixed[id] = min
        notes.push(`${id}: ${(w * 100).toFixed(2)}% lifted to the ${(min * 100).toFixed(2)}% minimum`)
        moved = true
      }
    }
    if (!moved) {
      weights = { ...fixed, ...scaled }
      free = []
      break
    }
    free = free.filter((id) => fixed[id] === undefined)
    weights = { ...weights, ...fixed }
  }
  if (free.length > 0) weights = { ...fixed, ...Object.fromEntries(free.map((id) => [id, weights[id] ?? 0])) }
  return { weights: settle(normalise(weights)), notes }
}

/** Target weights for a basket under the methodology's rules, with every exclusion and cap explained. */
export function computeWeights(inputs: WeightInput[], rules: Rules): WeightResult {
  const excluded: Excluded[] = []
  const raw: Record<string, number> = {}
  for (const a of inputs) {
    if (a.price === null || !(a.price > 0)) {
      excluded.push({ id: a.id, reason: 'no price' })
      continue
    }
    if (rules.minLiquidityUsd > 0) {
      if (a.volume24h === null) {
        excluded.push({ id: a.id, reason: 'no 24h volume reading' })
        continue
      }
      if (a.volume24h < rules.minLiquidityUsd) {
        excluded.push({ id: a.id, reason: `24h volume ${Math.round(a.volume24h).toLocaleString('en-US')} USD below the ${rules.minLiquidityUsd.toLocaleString('en-US')} USD floor` })
        continue
      }
    }
    let w: number
    switch (rules.weighting) {
      case 'equal':
        w = 1
        break
      case 'cap':
        w = a.marketCap ?? 0
        if (!(w > 0)) {
          excluded.push({ id: a.id, reason: 'no market capitalisation' })
          continue
        }
        break
      case 'volume':
        w = a.volume24h ?? 0
        if (!(w > 0)) {
          excluded.push({ id: a.id, reason: 'no 24h volume' })
          continue
        }
        break
      case 'custom':
        w = rules.customWeights?.[a.id] ?? 0
        if (!(w > 0)) {
          excluded.push({ id: a.id, reason: 'no custom weight' })
          continue
        }
        break
    }
    raw[a.id] = w
  }
  const eligible = Object.keys(raw)
  const details: string[] = [`${labelOf(rules.weighting)}: ${eligible.length} of ${inputs.length} assets eligible${excluded.length ? ` (${excluded.map((e) => `${e.id}: ${e.reason}`).join('; ')})` : ''}`]
  if (eligible.length < 2) {
    details.push('fewer than two eligible assets: no basket')
    return { weights: {}, excluded, details }
  }
  const normalised = normalise(raw)
  details.push(`raw weights normalised to 100%: ${eligible.map((id) => `${id} ${((normalised[id] ?? 0) * 100).toFixed(2)}%`).join(', ')}`)
  const capped = applyCaps(normalised, rules.minWeight, rules.maxWeight)
  details.push(...capped.notes)
  details.push(`final: ${Object.entries(capped.weights).map(([id, w]) => `${id} ${(w * 100).toFixed(2)}%`).join(', ')}`)
  return { weights: capped.weights, excluded, details }
}

function labelOf(w: Weighting): string {
  return w === 'equal' ? 'equal weighting' : w === 'cap' ? 'market-cap weighting' : w === 'volume' ? 'volume weighting' : 'custom weighting'
}
