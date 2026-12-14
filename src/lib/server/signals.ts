import 'server-only'

import fs from 'node:fs'
import path from 'node:path'

import type { NarrativeScore, SignalReading } from '@/lib/narrative-engine/types'

/**
 * Historical signal storage: one reading per narrative per fresh market load, kept for seven days.
 *
 * Where it lives depends on the deployment:
 *   blob    — BLOB_READ_WRITE_TOKEN set: one JSON object in a private Vercel Blob store, shared by every
 *             instance and region and kept across deploys. Read at most once every ten minutes per instance,
 *             written only when a reading is added (so at most once every ten minutes in all).
 *   file    — development: .navreos/signals.json, so a restart keeps the history.
 *   memory  — otherwise: this process only.
 */
const KEEP_MS = 7 * 24 * 3_600_000
const MIN_GAP_MS = 10 * 60_000
const FILE = path.join(process.cwd(), '.navreos', 'signals.json')
const BLOB_PATH = 'signals/history.json'

export type SignalBackend = 'blob' | 'file' | 'memory'

export function signalBackend(): SignalBackend {
  if (process.env.BLOB_READ_WRITE_TOKEN) return 'blob'
  if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) return 'file'
  return 'memory'
}

export function signalStoreLabel(): string {
  const backend = signalBackend()
  if (backend === 'blob') return 'Vercel Blob · private store, shared by every instance, 7-day ring'
  if (backend === 'file') return 'memory + .navreos/signals.json (development)'
  return 'instance memory (no shared store configured)'
}

type Readings = Record<string, SignalReading[]>

let readings: Readings = {}
let loadedAt = 0
let loading: Promise<void> | null = null
let lastRecordedAt = 0

function parseReadings(parsed: unknown): Readings {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const out: Readings = {}
  for (const [id, rows] of Object.entries(parsed as Record<string, unknown>)) {
    if (!Array.isArray(rows)) continue
    out[id] = rows.filter((r): r is SignalReading => !!r && typeof r === 'object' && typeof (r as SignalReading).at === 'number' && typeof (r as SignalReading).score === 'number').sort((a, b) => a.at - b.at)
  }
  return out
}

/** Union of two histories by reading time, so two instances writing in turn lose nothing. */
function merge(a: Readings, b: Readings): Readings {
  const out: Readings = {}
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const byAt = new Map<number, SignalReading>()
    for (const r of [...(a[id] ?? []), ...(b[id] ?? [])]) byAt.set(r.at, r)
    out[id] = [...byAt.values()].sort((x, y) => x.at - y.at)
  }
  return out
}

function latestAt(r: Readings): number {
  let at = 0
  for (const rows of Object.values(r)) for (const row of rows) at = Math.max(at, row.at)
  return at
}

async function readStore(): Promise<Readings> {
  const backend = signalBackend()
  if (backend === 'blob') {
    const { get } = await import('@vercel/blob')
    const result = await get(BLOB_PATH, { access: 'private' })
    if (!result || result.statusCode !== 200 || !result.stream) return {}
    const text = await new Response(result.stream).text()
    return parseReadings(JSON.parse(text))
  }
  if (backend === 'file') {
    try {
      return parseReadings(JSON.parse(fs.readFileSync(FILE, 'utf8')))
    } catch {
      return {}
    }
  }
  return {}
}

async function writeStore(data: Readings): Promise<void> {
  const backend = signalBackend()
  const body = JSON.stringify(data)
  if (backend === 'blob') {
    const { put } = await import('@vercel/blob')
    await put(BLOB_PATH, body, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' })
    return
  }
  if (backend === 'file') {
    fs.mkdirSync(path.dirname(FILE), { recursive: true })
    fs.writeFileSync(FILE, body)
  }
}

/**
 * Makes sure the history is loaded (and, for the shared store, not older than the recording gap). Never
 * throws: a store that cannot be read leaves whatever this instance already holds.
 */
export async function loadSignals(now = Date.now()): Promise<void> {
  if (loadedAt && now - loadedAt < MIN_GAP_MS) return
  if (loading) return loading
  loading = readStore()
    .then((stored) => {
      readings = merge(readings, stored)
      lastRecordedAt = Math.max(lastRecordedAt, latestAt(readings))
    })
    .catch((error: unknown) => {
      console.warn('[signals] store read failed:', error instanceof Error ? error.message : error)
    })
    .finally(() => {
      loadedAt = Date.now()
      loading = null
    })
  return loading
}

/** Stores the scores computed from a market load stamped `at`, once per load and at most every ten minutes. */
export async function recordScores(at: number, narratives: NarrativeScore[]): Promise<void> {
  await loadSignals(at)
  if (at <= lastRecordedAt || at - lastRecordedAt < MIN_GAP_MS) return
  lastRecordedAt = at
  const cutoff = at - KEEP_MS
  const next: Readings = {}
  for (const [id, rows] of Object.entries(readings)) next[id] = rows.filter((r) => r.at >= cutoff)
  for (const n of narratives) {
    const rows = next[n.id] ?? []
    rows.push({ at, score: n.score, volume24h: n.volume24h, marketCap: n.marketCap })
    next[n.id] = rows
  }
  readings = next
  try {
    await writeStore(readings)
  } catch (error) {
    console.warn('[signals] store write failed:', error instanceof Error ? error.message : error)
  }
}

/** The history as this instance holds it; call `loadSignals` first when freshness matters. */
export function signalHistory(): Readings {
  return readings
}

export async function signalHistoryOf(id: string): Promise<SignalReading[]> {
  await loadSignals()
  return readings[id] ?? []
}
