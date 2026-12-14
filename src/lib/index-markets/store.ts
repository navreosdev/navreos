import 'server-only'

import fs from 'node:fs'
import path from 'node:path'

import { fundingDocumentSchema, ledgerDocumentSchema, seriesDocumentSchema, type FundingDocument, type LedgerDocument, type SeriesDocument } from './types'

/**
 * Persistence of the index engine: three JSON documents.
 *   ledger  — compositions and rebalance events per market. Append-only; written when an event is added.
 *   funding — hourly funding readings per market (a week). Written once an hour.
 *   series  — the engine's own candle rings and recent marks. Written at most every fifteen minutes.
 * Backends follow the signal store: a private Vercel Blob store when BLOB_READ_WRITE_TOKEN is set, a file
 * under .navreos/ in development, instance memory otherwise. A sample dataset is never written here.
 */
export type IndexStoreBackend = 'blob' | 'file' | 'memory'

const DIR = path.join(process.cwd(), '.navreos')
// one literal path per document: a computed path makes the build's file tracer include the whole project
const LEDGER_FILE = path.join(process.cwd(), '.navreos', 'index-ledger.json')
const FUNDING_FILE = path.join(process.cwd(), '.navreos', 'index-funding.json')
const SERIES_FILE = path.join(process.cwd(), '.navreos', 'index-series.json')
type Kind = 'ledger' | 'funding' | 'series'
const BLOBS: Record<Kind, string> = { ledger: 'index-markets/ledger.json', funding: 'index-markets/funding.json', series: 'index-markets/series.json' }

function readFile(kind: Kind): string {
  switch (kind) {
    case 'ledger':
      return fs.readFileSync(LEDGER_FILE, 'utf8')
    case 'funding':
      return fs.readFileSync(FUNDING_FILE, 'utf8')
    case 'series':
      return fs.readFileSync(SERIES_FILE, 'utf8')
  }
}

function writeFile(kind: Kind, body: string): void {
  switch (kind) {
    case 'ledger':
      fs.writeFileSync(LEDGER_FILE, body)
      return
    case 'funding':
      fs.writeFileSync(FUNDING_FILE, body)
      return
    case 'series':
      fs.writeFileSync(SERIES_FILE, body)
      return
  }
}

export function indexStoreBackend(): IndexStoreBackend {
  if (process.env.BLOB_READ_WRITE_TOKEN) return 'blob'
  if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) return 'file'
  return 'memory'
}

export function indexStoreLabel(): string {
  const b = indexStoreBackend()
  if (b === 'blob') return 'Vercel Blob · private store, shared by every instance; ledger on events, candles every 15 min'
  if (b === 'file') return 'memory + .navreos/index-*.json (development)'
  return 'instance memory (no shared store configured): history restarts with the instance'
}

export const EMPTY_LEDGER: LedgerDocument = { version: 1, markets: {} }
export const EMPTY_SERIES: SeriesDocument = { version: 1, markets: {} }
export const EMPTY_FUNDING: FundingDocument = { version: 1, markets: {} }

async function readText(kind: Kind): Promise<string | null> {
  const backend = indexStoreBackend()
  if (backend === 'blob') {
    const { get } = await import('@vercel/blob')
    const result = await get(BLOBS[kind], { access: 'private' })
    if (!result || result.statusCode !== 200 || !result.stream) return null
    return new Response(result.stream).text()
  }
  if (backend === 'file') {
    try {
      return readFile(kind)
    } catch {
      return null
    }
  }
  return null
}

async function writeText(kind: Kind, body: string): Promise<void> {
  const backend = indexStoreBackend()
  if (backend === 'blob') {
    const { put } = await import('@vercel/blob')
    await put(BLOBS[kind], body, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' })
    return
  }
  if (backend === 'file') {
    fs.mkdirSync(DIR, { recursive: true })
    writeFile(kind, body)
  }
}

/** Reads the ledger. Throws when the store cannot be reached; an unreadable document is reported and treated as empty. */
export async function readLedger(): Promise<LedgerDocument> {
  const text = await readText('ledger')
  if (!text) return EMPTY_LEDGER
  const parsed = ledgerDocumentSchema.safeParse(JSON.parse(text))
  if (!parsed.success) {
    console.warn('[index-markets] stored ledger has an unexpected shape; starting from an empty ledger')
    return EMPTY_LEDGER
  }
  return parsed.data
}

export async function writeLedger(doc: LedgerDocument): Promise<void> {
  await writeText('ledger', JSON.stringify(doc))
}

export async function readFunding(): Promise<FundingDocument> {
  const text = await readText('funding')
  if (!text) return EMPTY_FUNDING
  const parsed = fundingDocumentSchema.safeParse(JSON.parse(text))
  if (!parsed.success) {
    console.warn('[index-markets] stored funding has an unexpected shape; starting from no readings')
    return EMPTY_FUNDING
  }
  return parsed.data
}

export async function writeFunding(doc: FundingDocument): Promise<void> {
  await writeText('funding', JSON.stringify(doc))
}

export async function readSeries(): Promise<SeriesDocument> {
  const text = await readText('series')
  if (!text) return EMPTY_SERIES
  const parsed = seriesDocumentSchema.safeParse(JSON.parse(text))
  if (!parsed.success) {
    console.warn('[index-markets] stored series has an unexpected shape; starting from empty rings')
    return EMPTY_SERIES
  }
  return parsed.data
}

export async function writeSeries(doc: SeriesDocument): Promise<void> {
  await writeText('series', JSON.stringify(doc))
}
