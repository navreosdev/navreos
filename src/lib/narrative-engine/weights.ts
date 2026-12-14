import { COMPONENT_KEYS, DEFAULT_WEIGHTS, type ComponentKey, type Weights } from './types'

/** Reads weights from a query string value "25,20,20,15,10,10" (momentum, volume, activity, attention, flow, correlation). */
export function parseWeights(text: string | null | undefined): Weights {
  if (!text) return { ...DEFAULT_WEIGHTS }
  const parts = text.split(',').map((p) => Number(p.trim()))
  if (parts.length !== COMPONENT_KEYS.length || parts.some((p) => !Number.isFinite(p) || p < 0 || p > 100)) return { ...DEFAULT_WEIGHTS }
  const out = { ...DEFAULT_WEIGHTS }
  COMPONENT_KEYS.forEach((key, i) => {
    out[key] = Math.round(parts[i] as number)
  })
  return out
}

export function serializeWeights(w: Weights): string {
  return COMPONENT_KEYS.map((k) => w[k]).join(',')
}

export function isDefaultWeights(w: Weights): boolean {
  return COMPONENT_KEYS.every((k) => w[k] === DEFAULT_WEIGHTS[k])
}

/** Scales the weights so they sum to 100; a zero total falls back to the defaults. */
export function normalizeWeights(w: Weights): Weights {
  const total = COMPONENT_KEYS.reduce((s, k) => s + Math.max(0, w[k]), 0)
  if (total <= 0) return { ...DEFAULT_WEIGHTS }
  const out = {} as Weights
  for (const k of COMPONENT_KEYS) out[k] = (Math.max(0, w[k]) / total) * 100
  return out
}

/** Weight actually applied to each component: components without data give their weight to the others. */
export function appliedWeights(w: Weights, available: Record<ComponentKey, boolean>): Weights {
  const total = COMPONENT_KEYS.reduce((s, k) => s + (available[k] ? Math.max(0, w[k]) : 0), 0)
  const out = {} as Weights
  for (const k of COMPONENT_KEYS) out[k] = available[k] && total > 0 ? (Math.max(0, w[k]) / total) * 100 : 0
  return out
}
