import 'server-only'

import Anthropic from '@anthropic-ai/sdk'

import type { Snapshot } from '@/lib/market-data/snapshot'
import { gatewaySpentToday, noteGatewaySpend } from '@/lib/server/budget'

import { buildContext, SYSTEM_PROMPT } from './context'
import { limitedAnswer } from './limited'

/**
 * Which engine answers the AI Quant Agent, decided at request time:
 *   ANTHROPIC_API_KEY set                      → Claude through the Anthropic SDK
 *   a Vercel deployment (its OIDC token present) → Claude through the Vercel AI Gateway, with the deployment's
 *                                                own token and no key; NAVREOS_AI_GATEWAY=0 switches this off
 *   otherwise                                  → LIMITED ANALYSIS MODE (deterministic, from the snapshot)
 * The model never sees anything but the snapshot document and the conversation.
 */
export type EngineKind = 'anthropic' | 'gateway' | 'limited'

export interface EngineStatus {
  engine: EngineKind
  model: string | null
  label: string
  dailyCapUsd: number
}

const MODEL = process.env.NAVREOS_AI_MODEL?.trim() || 'claude-sonnet-5-5'
const CAP = Number(process.env.NAVREOS_AI_DAILY_CAP_USD ?? 1)
const GATEWAY_URL = 'https://ai-gateway.vercel.sh'

function oidcToken(): string | null {
  const ctx = (globalThis as unknown as Record<symbol, { get?: () => { headers?: Record<string, string> } } | undefined>)[Symbol.for('@vercel/request-context')]
  const fromHeader = ctx?.get?.()?.headers?.['x-vercel-oidc-token']
  return fromHeader || process.env.VERCEL_OIDC_TOKEN || null
}

/** Gateway model ids spell the version with a dot: claude-sonnet-5-5 → anthropic/claude-sonnet-5.5. */
export const gatewayModelId = (model: string): string => `anthropic/${model.replace(/-(\d+)-(\d+)$/, '-$1.$2')}`

export function engineStatus(): EngineStatus {
  if (CAP <= 0) return { engine: 'limited', model: null, label: 'LIMITED ANALYSIS MODE (model path disabled by cap)', dailyCapUsd: CAP }
  if (process.env.ANTHROPIC_API_KEY) return { engine: 'anthropic', model: MODEL, label: `Claude ${MODEL} (Anthropic API)`, dailyCapUsd: CAP }
  if (process.env.NAVREOS_AI_GATEWAY !== '0' && oidcToken()) return { engine: 'gateway', model: MODEL, label: `Claude ${MODEL} (Vercel AI Gateway)`, dailyCapUsd: CAP }
  return { engine: 'limited', model: null, label: 'LIMITED ANALYSIS MODE (no model configured)', dailyCapUsd: CAP }
}

/* ---------------------------------------------------------------- spending ledger */
interface Spend {
  day: string
  usd: number
}
let spend: Spend = { day: '', usd: 0 }
// Published list prices per token (USD) for the key path; the gateway path is measured from the gateway's ledger.
const PRICE = { input: 0.000003, output: 0.000015 }

function dayKey(now: number) {
  return new Date(now).toISOString().slice(0, 10)
}

/** The key path's own estimate for today (this instance). */
export function spentToday(now = Date.now()): number {
  if (spend.day !== dayKey(now)) spend = { day: dayKey(now), usd: 0 }
  return spend.usd
}

function book(usd: number, now = Date.now()) {
  spentToday(now)
  spend.usd += usd
}

/** What the active engine has spent today, in USD; null when the ledger cannot be read. */
export async function spentTodayUsd(): Promise<number | null> {
  const status = engineStatus()
  if (status.engine === 'gateway') return gatewaySpentToday(oidcToken() ?? '').catch(() => null)
  return spentToday()
}

export interface Turn {
  role: 'user' | 'assistant'
  content: string
}

export interface AgentAnswer {
  engine: EngineKind
  model: string | null
  text: string
  dataAsOf: number
  sample: boolean
  usage: { inputTokens: number; outputTokens: number; usd: number } | null
}

export async function answer(question: string, history: Turn[], snapshot: Snapshot): Promise<AgentAnswer> {
  const status = engineStatus()
  const base = { dataAsOf: snapshot.dataAsOf, sample: snapshot.sample }
  if (status.engine === 'limited') return { ...base, engine: 'limited', model: null, text: limitedAnswer(question, snapshot), usage: null }
  const paused = (why: string): AgentAnswer => ({ ...base, engine: 'limited', model: null, text: `${limitedAnswer(question, snapshot)}\n\n[model path paused: ${why}; this answer came from LIMITED ANALYSIS MODE]`, usage: null })
  const token = oidcToken() ?? ''
  if (status.engine === 'gateway') {
    const spent = await gatewaySpentToday(token).catch(() => null)
    if (spent === null) return paused('the gateway ledger could not be read')
    if (spent >= CAP) return paused(`today's spending cap of $${CAP.toFixed(2)} is reached`)
  } else if (spentToday() >= CAP) {
    return paused(`today's spending cap of $${CAP.toFixed(2)} is reached`)
  }
  const client = status.engine === 'anthropic' ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }) : new Anthropic({ apiKey: token, baseURL: GATEWAY_URL })
  const model = status.engine === 'gateway' ? gatewayModelId(MODEL) : MODEL
  const context = buildContext(snapshot)
  const messages: Anthropic.MessageParam[] = [
    ...history.slice(-8).map((t) => ({ role: t.role, content: t.content }) as Anthropic.MessageParam),
    { role: 'user', content: `DATA:\n${context}\n\nQUESTION:\n${question}` },
  ]
  const res = await client.messages.create({ model, max_tokens: 900, system: SYSTEM_PROMPT, messages })
  const text = res.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim()
  const usd = res.usage.input_tokens * PRICE.input + res.usage.output_tokens * PRICE.output
  if (status.engine === 'gateway') noteGatewaySpend(usd)
  else book(usd)
  if (!text) throw new Error('the model returned no text')
  return { ...base, engine: status.engine, model: MODEL, text, usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens, usd } }
}
