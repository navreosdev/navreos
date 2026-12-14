import { after } from 'next/server'
import 'server-only'

import { fetchPriceChart, type ChartPeriod, type DailyPoint } from '@/lib/market-data/defillama'
import { getDailyHistory } from '@/lib/market-data/history'
import { DEFINITIONS as NARRATIVES, getSnapshot, loadMarkets, loadPerps, type Snapshot } from '@/lib/market-data/snapshot'
import type { AssetMarket, PerpMarket } from '@/lib/market-data/types'
import { cached } from '@/lib/server/cache'

import { aggregate, applySample, bucketStart, closeAt, fromPoints, mergeCandles, mergeRings, pack, sparkOf, stats24h, unpack } from './candles'
import { INDEX_DEFINITIONS, indexDefinition } from './definitions'
import { backfill, compositionAt, dailySeries, dayStart, driftedWeights, DAY_MS, HOUR_MS, maxDrift, nextDue, nextRebalance, rebalance, round, valueOf, valueSeries, type PriceRow } from './engine'
import { basketFunding, fundingSummary, nextFundingAt, toRecord, type BasketFunding } from './funding'
import { indexFreshness, pricesOf, quoteConstituents } from './quotes'
import { annualisedVolatility, concentration, drawdown, returnOverPct } from './risk'
import { EMPTY_FUNDING, EMPTY_LEDGER, EMPTY_SERIES, indexStoreBackend, indexStoreLabel, readFunding, readLedger, readSeries, writeFunding, writeLedger, writeSeries } from './store'
import { INTERVALS, RING_SIZE, type Candle, type Composition, type ConstituentQuote, type Freshness, type FundingDocument, type FundingRecord, type IndexMarketDefinition, type IndexPoint, type IndexSnapshot, type Interval, type LedgerDocument, type MarketLedger, type SeriesDocument } from './types'
import type { ConstituentView, EngineMode, EngineStatus, FundingView, IndexCandlesResponse, IndexFundingResponse, IndexMarketDetail, IndexMarketResponse, IndexMarketsResponse, IndexMarketSummary, IndexStats, MarketStatus } from './wire'

/**
 * THE INDEX ENGINE RUNTIME. One tick: read the market rows and venue list (both cached by their loaders),
 * quote every constituent, value every index against the composition in force, execute rebalances that are
 * due, record a mark into the candle rings, read the hour's funding, persist what changed. Ticks are run at
 * most every fifteen seconds, by whoever reads the API first and by the scheduled job.
 *
 * Two runtimes exist: the live one, persisted, and a sample one that is built from the recorded development
 * dataset when the live providers cannot be read. The sample runtime is never written to the store and every
 * figure it produces is labelled SAMPLE.
 */
const TICK_MS = 15_000
const MARK_MS = 60_000
const FLUSH_MS = 15 * 60_000
const BACKFILL_RETRY_MS = 10 * 60_000
const SNAPSHOTS_KEEP = 1440
const FUNDING_KEEP = 168
const BACKFILL_CONCURRENCY = 4
const DERIVED_REFRESH_MS = 15 * 60_000
const DERIVED_PER_TICK = 4

interface LastMark {
  at: number
  value: number
  asOf: number
  freshness: Freshness
  quotes: Record<string, ConstituentQuote>
  weights: Record<string, number>
  notes: string[]
  funding: BasketFunding | null
  missing: string[]
}

interface Runtime {
  def: IndexMarketDefinition
  ledger: MarketLedger
  rings: Record<Interval, Candle[]>
  snapshots: IndexSnapshot[]
  carried: Record<string, { price: number; at: number }>
  last: LastMark | null
  pending: string | null
  backfillTriedAt: number
  backfillNotes: string[]
  /** Provider 15-minute closes valued against the compositions, for the 24h statistics before the engine's own ring reaches back a day. */
  derived15m: { candles: Candle[]; at: number } | null
  seriesDirty: boolean
  error: string | null
}

interface Engine {
  mode: EngineMode
  runtimes: Map<string, Runtime>
  loaded: boolean
  lastTickAt: number
  tickCount: number
  ledgerWrittenAt: number | null
  fundingWrittenAt: number | null
  seriesFlushedAt: number | null
  snapshot: Snapshot | null
  assets: Map<string, AssetMarket>
  perps: Map<string, PerpMarket>
  marketsAt: number
  note: string | null
}

/* ------------------------------------------------------------------ static lookups */
/** Venue perpetual per asset id and display metadata, from the narrative mapping. */
export const PERP_OF: Record<string, string | null> = {}
const META: Record<string, { symbol: string; name: string; image: string | null }> = {}
for (const n of NARRATIVES) {
  for (const a of n.assets) {
    if (a.perp) PERP_OF[a.id] = a.perp
    else if (PERP_OF[a.id] === undefined) PERP_OF[a.id] = null
    META[a.id] ??= { symbol: a.symbol.toUpperCase(), name: a.name, image: a.image ?? null }
  }
}

const emptyRings = (): Record<Interval, Candle[]> => Object.fromEntries(INTERVALS.map((i) => [i, [] as Candle[]])) as Record<Interval, Candle[]>
const emptyLedger = (): MarketLedger => ({ compositions: [], rebalances: [], funding: [] })

function makeEngine(mode: EngineMode): Engine {
  return { mode, runtimes: new Map(), loaded: mode === 'sample', lastTickAt: 0, tickCount: 0, ledgerWrittenAt: null, fundingWrittenAt: null, seriesFlushedAt: null, snapshot: null, assets: new Map(), perps: new Map(), marketsAt: 0, note: null }
}

const engines: Record<EngineMode, Engine> = { live: makeEngine('live'), sample: makeEngine('sample') }
let activeMode: EngineMode = 'live'
let inflight: Promise<Engine> | null = null

function runtimeOf(engine: Engine, def: IndexMarketDefinition): Runtime {
  let rt = engine.runtimes.get(def.id)
  if (!rt) {
    rt = { def, ledger: emptyLedger(), rings: emptyRings(), snapshots: [], carried: {}, last: null, pending: null, backfillTriedAt: 0, backfillNotes: [], derived15m: null, seriesDirty: false, error: null }
    engine.runtimes.set(def.id, rt)
  }
  return rt
}

/* ------------------------------------------------------------------ merging (two instances may write in turn) */
export function mergeLedger(a: MarketLedger, b: MarketLedger): MarketLedger {
  const events = new Map<string, MarketLedger['rebalances'][number]>()
  for (const e of [...a.rebalances, ...b.rebalances]) {
    const cur = events.get(e.id)
    if (!cur || e.at < cur.at) events.set(e.id, e)
  }
  const keptAt = new Set([...events.values()].map((e) => e.at))
  const comps = new Map<number, Composition>()
  for (const c of [...a.compositions, ...b.compositions]) if (keptAt.has(c.effectiveAt)) comps.set(c.effectiveAt, c)
  return {
    compositions: [...comps.values()].sort((x, y) => x.effectiveAt - y.effectiveAt),
    rebalances: [...events.values()].sort((x, y) => x.at - y.at),
    funding: mergeFunding(a.funding, b.funding),
  }
}

export function mergeFunding(a: FundingRecord[], b: FundingRecord[]): FundingRecord[] {
  const byHour = new Map<number, FundingRecord>()
  for (const f of [...a, ...b]) if (!byHour.has(f.hour)) byHour.set(f.hour, f)
  return [...byHour.values()].sort((x, y) => x.hour - y.hour).slice(-FUNDING_KEEP)
}

function mergeSnapshots(a: IndexSnapshot[], b: IndexSnapshot[]): IndexSnapshot[] {
  const byT = new Map<number, IndexSnapshot>()
  for (const s of [...a, ...b]) byT.set(s.t, s)
  return [...byT.values()].sort((x, y) => x.t - y.t).slice(-SNAPSHOTS_KEEP)
}

async function loadEngine(engine: Engine): Promise<void> {
  let ledger: LedgerDocument = EMPTY_LEDGER
  let funding: FundingDocument = EMPTY_FUNDING
  let series: SeriesDocument = EMPTY_SERIES
  try {
    ;[ledger, funding, series] = await Promise.all([readLedger(), readFunding(), readSeries()])
  } catch (error) {
    engine.note = `store read failed: ${error instanceof Error ? error.message : 'error'}`
    console.warn('[index-markets]', engine.note)
  }
  for (const def of INDEX_DEFINITIONS) {
    const rt = runtimeOf(engine, def)
    const stored = ledger.markets[def.id]
    if (stored) rt.ledger = mergeLedger(rt.ledger, { ...stored, funding: [] })
    const f = funding.markets[def.id]
    if (f) rt.ledger = { ...rt.ledger, funding: mergeFunding(rt.ledger.funding, f) }
    const s = series.markets[def.id]
    if (s) {
      for (const i of INTERVALS) {
        const packed = s.candles[i]
        if (packed) rt.rings[i] = mergeRings(rt.rings[i], packed.map(unpack), RING_SIZE[i])
      }
      rt.snapshots = mergeSnapshots(rt.snapshots, s.snapshots)
    }
  }
  engine.loaded = true
}

async function persistLedger(engine: Engine, now: number): Promise<void> {
  let stored: LedgerDocument
  try {
    stored = await readLedger()
  } catch (error) {
    engine.note = `ledger not written: store read failed (${error instanceof Error ? error.message : 'error'})`
    console.warn('[index-markets]', engine.note)
    return
  }
  const markets: LedgerDocument['markets'] = { ...stored.markets }
  for (const rt of engine.runtimes.values()) {
    const theirs = stored.markets[rt.def.id]
    const merged = mergeLedger(theirs ? { ...theirs, funding: [] } : emptyLedger(), rt.ledger)
    markets[rt.def.id] = { compositions: merged.compositions, rebalances: merged.rebalances }
    rt.ledger = merged
  }
  try {
    await writeLedger({ version: 1, markets })
    engine.ledgerWrittenAt = now
    engine.note = null
  } catch (error) {
    engine.note = `ledger write failed: ${error instanceof Error ? error.message : 'error'}`
    console.warn('[index-markets]', engine.note)
  }
}

async function persistFunding(engine: Engine, now: number): Promise<void> {
  let stored: FundingDocument
  try {
    stored = await readFunding()
  } catch {
    stored = EMPTY_FUNDING
  }
  const markets: FundingDocument['markets'] = { ...stored.markets }
  for (const rt of engine.runtimes.values()) {
    const merged = mergeFunding(stored.markets[rt.def.id] ?? [], rt.ledger.funding)
    markets[rt.def.id] = merged
    rt.ledger = { ...rt.ledger, funding: merged }
  }
  try {
    await writeFunding({ version: 1, markets })
    engine.fundingWrittenAt = now
  } catch (error) {
    console.warn('[index-markets] funding write failed:', error instanceof Error ? error.message : error)
  }
}

async function persistSeries(engine: Engine, now: number): Promise<void> {
  let stored: SeriesDocument
  try {
    stored = await readSeries()
  } catch {
    stored = EMPTY_SERIES
  }
  const markets: SeriesDocument['markets'] = { ...stored.markets }
  for (const rt of engine.runtimes.values()) {
    const s = stored.markets[rt.def.id]
    const candles: Record<string, ReturnType<typeof pack>[]> = {}
    for (const i of INTERVALS) {
      const theirs = s?.candles[i]?.map(unpack) ?? []
      rt.rings[i] = mergeRings(rt.rings[i], theirs, RING_SIZE[i])
      candles[i] = rt.rings[i].map(pack)
    }
    rt.snapshots = mergeSnapshots(rt.snapshots, s?.snapshots ?? [])
    markets[rt.def.id] = { candles, snapshots: rt.snapshots }
    rt.seriesDirty = false
  }
  try {
    await writeSeries({ version: 1, markets })
    engine.seriesFlushedAt = now
  } catch (error) {
    console.warn('[index-markets] series write failed:', error instanceof Error ? error.message : error)
  }
}

/* ------------------------------------------------------------------ the tick */
export async function runTick(force = false): Promise<Engine> {
  const now = Date.now()
  const current = engines[activeMode]
  if (!force && current.lastTickAt && now - current.lastTickAt < TICK_MS) return current
  if (inflight) return inflight
  inflight = doTick(now).finally(() => {
    inflight = null
  })
  return inflight
}

async function doTick(now: number): Promise<Engine> {
  const [markets, perps, snapshot] = await Promise.all([loadMarkets(), loadPerps(), getSnapshot().catch(() => null)])
  const mode: EngineMode = markets.state === 'sample' ? 'sample' : 'live'
  const engine = engines[mode]
  if (!engine.loaded) await loadEngine(engine)
  engine.assets = new Map(markets.value.map((a) => [a.id, a]))
  // a recorded venue sample carries no current marks and no current funding: in live mode it is not used at all
  engine.perps = new Map(perps.state === 'sample' && mode === 'live' ? [] : perps.value.map((p) => [p.symbol, p]))
  engine.snapshot = snapshot
  engine.marketsAt = markets.at
  // reconstruction of markets without a ledger, a few at a time; each one is persisted as it lands so a
  // function that times out halfway leaves the finished markets stored
  const pending = INDEX_DEFINITIONS.map((def) => runtimeOf(engine, def)).filter((rt) => rt.ledger.compositions.length === 0 && now - rt.backfillTriedAt > BACKFILL_RETRY_MS)
  for (let i = 0; i < pending.length; i += BACKFILL_CONCURRENCY) {
    const batch = pending.slice(i, i + BACKFILL_CONCURRENCY)
    const landed = await Promise.all(
      batch.map(async (rt) => {
        rt.backfillTriedAt = now
        try {
          return await backfillRuntime(rt, engine, now)
        } catch (error) {
          rt.error = error instanceof Error ? error.message : 'reconstruction failed'
          console.warn(`[index-markets] ${rt.def.id}:`, rt.error)
          return false
        }
      }),
    )
    if (mode === 'live' && landed.some(Boolean)) await persistLedger(engine, now)
  }
  if (mode === 'live') scheduleDerived(engine, now)
  let ledgerDirty = false
  let fundingDirty = false
  for (const def of INDEX_DEFINITIONS) {
    const rt = runtimeOf(engine, def)
    try {
      const changed = markRuntime(rt, engine, now)
      ledgerDirty ||= changed.ledger
      fundingDirty ||= changed.funding
      rt.error = null
    } catch (error) {
      rt.error = error instanceof Error ? error.message : 'tick failed'
      console.warn(`[index-markets] ${def.id}:`, rt.error)
    }
  }
  engine.lastTickAt = now
  engine.tickCount += 1
  activeMode = mode
  if (mode === 'live') {
    if (ledgerDirty) await persistLedger(engine, now)
    if (fundingDirty) await persistFunding(engine, now)
    const dirty = [...engine.runtimes.values()].some((rt) => rt.seriesDirty)
    if (dirty && (engine.seriesFlushedAt === null || now - engine.seriesFlushedAt > FLUSH_MS)) await persistSeries(engine, now)
  }
  return engine
}

/** Reconstructs the composition history of an index from daily closes and seeds its daily and weekly candles. */
async function backfillRuntime(rt: Runtime, engine: Engine, now: number): Promise<boolean> {
  const def = rt.def
  const ids = def.methodology.constituents
  const h = await getDailyHistory(ids, 365)
  const reference: Parameters<typeof backfill>[0]['reference'] = {}
  for (const id of ids) {
    const a = engine.assets.get(id)
    reference[id] = { marketCap: a?.marketCap ?? null, price: a?.price ?? null, volume24h: a?.volume24h ?? null }
  }
  const r = backfill({ def, history: h.series, reference, stored: rt.ledger.compositions, until: now })
  rt.backfillNotes = [h.state === 'sample' ? 'history: the recorded sample dataset (DefiLlama could not be read)' : `history: DefiLlama daily closes, read ${new Date(h.at).toISOString()}`, 'historical market caps approximated as today’s cap scaled by price (constant supply); historical volumes taken as today’s', ...r.notes]
  if (r.compositions.length === 0) return false
  rt.ledger = mergeLedger(rt.ledger, { compositions: r.compositions, rebalances: r.events, funding: [] })
  seedDailyRings(rt, h.series)
  return true
}

function seedDailyRings(rt: Runtime, history: Record<string, DailyPoint[]>): void {
  const points = dailySeries(rt.def, rt.ledger.compositions, history)
  const first = rt.ledger.compositions[0]
  if (first) points.unshift({ t: dayStart(first.effectiveAt - 1), value: first.indexValue })
  const daily = fromPoints(points, '1d', true)
  rt.rings['1d'] = mergeRings(daily, rt.rings['1d'], RING_SIZE['1d'])
  rt.rings['1w'] = mergeRings(aggregate(daily, '1w'), rt.rings['1w'], RING_SIZE['1w'])
  rt.seriesDirty = true
}

/** Values one index now, executes a due rebalance, records the mark and the hour's funding. Says what changed. */
function markRuntime(rt: Runtime, engine: Engine, now: number): { ledger: boolean; funding: boolean } {
  const def = rt.def
  const m = def.methodology
  const sample = engine.mode === 'sample'
  const q = quoteConstituents({ ids: m.constituents, assets: engine.assets, perps: engine.perps, perpOf: PERP_OF, carried: rt.carried, now, sample })
  for (const quote of Object.values(q.quotes)) if (quote.source !== 'carried') rt.carried[quote.id] = { price: quote.price, at: quote.at }
  const prices = pricesOf(q.quotes)
  const marketCaps: Record<string, number | null> = {}
  const volumes: Record<string, number | null> = {}
  for (const id of m.constituents) {
    const a = engine.assets.get(id)
    marketCaps[id] = a?.marketCap ?? null
    volumes[id] = a?.volume24h ?? null
  }
  let dirty = false
  let fundingDirty = false
  let current = compositionAt(rt.ledger.compositions, now)
  if (!current) {
    const minCount = Math.max(2, Math.ceil(m.constituents.length * 0.6))
    if (Object.keys(prices).length < minCount) {
      rt.pending = `inception pending: ${Object.keys(prices).length} of ${m.constituents.length} constituents have a price (${minCount} needed)`
      rt.last = null
      return { ledger: false, funding: false }
    }
    const r = rebalance({ def, prev: null, at: now, prices, marketCaps, volumes, reason: 'inception on current quotes (no daily history available)', kind: 'live', dueAt: null })
    if (!r.ok) {
      rt.pending = `inception pending: ${r.reason}`
      rt.last = null
      return { ledger: false, funding: false }
    }
    rt.ledger = mergeLedger(rt.ledger, { compositions: [r.composition], rebalances: [r.event], funding: [] })
    current = r.composition
    dirty = true
  }
  rt.pending = null
  const notes: string[] = []
  // value the basket; a constituent without any price keeps the price it was last rebalanced at, and the index is halted
  const valuation: Record<string, number> = { ...prices }
  const missingInBasket: string[] = []
  for (const id of Object.keys(current.units)) {
    if (valuation[id] === undefined) {
      valuation[id] = current.prices[id] as number
      missingInBasket.push(id)
    }
  }
  const { value } = valueOf(current.units, valuation)
  const drifted = driftedWeights(current.units, valuation)
  const fresh = indexFreshness(q.quotes, drifted, missingInBasket, sample, now)
  notes.push(...fresh.notes)
  // rebalances due
  const due = nextDue(m.rebalance.schedule, current.effectiveAt)
  const canRebalance = def.status === 'active' && (fresh.freshness === 'live' || fresh.freshness === 'stale' || fresh.freshness === 'sample')
  let reason: string | null = null
  let dueAt: number | null = null
  if (due <= now) {
    let latest = due
    while (nextDue(m.rebalance.schedule, latest) <= now) latest = nextDue(m.rebalance.schedule, latest)
    reason = `scheduled:${m.rebalance.schedule}`
    dueAt = latest
  } else if (m.rebalance.thresholdPct !== null && now - current.effectiveAt > HOUR_MS) {
    const d = maxDrift(current.weights, drifted)
    if (d.pp >= m.rebalance.thresholdPct) reason = `threshold:${d.id} drifted ${d.pp.toFixed(1)} pp (limit ${m.rebalance.thresholdPct} pp)`
  }
  if (reason && !canRebalance) notes.push(`${reason} postponed: the index is ${fresh.freshness}`)
  if (reason && canRebalance) {
    const r = rebalance({ def, prev: current, at: now, prices, marketCaps, volumes, reason, kind: 'live', dueAt })
    if (r.ok) {
      if (!rt.ledger.rebalances.some((e) => e.id === r.event.id)) {
        rt.ledger = mergeLedger(rt.ledger, { compositions: [r.composition], rebalances: [r.event], funding: [] })
        current = r.composition
        dirty = true
      }
    } else notes.push(`rebalance postponed: ${r.reason}`)
  }
  // the mark, into every ring, once a minute
  const lastSnap = rt.snapshots[rt.snapshots.length - 1]
  if (!lastSnap || now - lastSnap.t >= MARK_MS) {
    for (const i of INTERVALS) rt.rings[i] = applySample(rt.rings[i], i, now, value)
    rt.snapshots = trimSnapshots([...rt.snapshots, { t: now, value: round(value, 4), asOf: fresh.asOf, freshness: fresh.freshness }])
    rt.seriesDirty = true
  }
  // the hour's funding reading
  const funding = basketFunding(drifted, PERP_OF, engine.perps, def.perp.fundingCapPerInterval)
  const hour = Math.floor(now / HOUR_MS)
  const lastF = rt.ledger.funding[rt.ledger.funding.length - 1]
  if (!sample && funding && (!lastF || lastF.hour < hour)) {
    rt.ledger = { ...rt.ledger, funding: [...rt.ledger.funding, toRecord(def.id, now, funding)].slice(-FUNDING_KEEP) }
    fundingDirty = true
  }
  rt.last = { at: now, value, asOf: fresh.asOf, freshness: fresh.freshness, quotes: q.quotes, weights: drifted, notes, funding, missing: q.missing }
  return { ledger: dirty, funding: fundingDirty }
}

const trimSnapshots = (s: IndexSnapshot[]) => (s.length > SNAPSHOTS_KEEP ? s.slice(s.length - SNAPSHOTS_KEEP) : s)

/* ------------------------------------------------------------------ views */
export function engineStatus(): EngineStatus {
  const e = engines[activeMode]
  return {
    mode: e.mode,
    backend: indexStoreBackend(),
    label: indexStoreLabel(),
    lastTickAt: e.lastTickAt,
    tickCount: e.tickCount,
    ledgerWrittenAt: e.ledgerWrittenAt ?? e.fundingWrittenAt,
    seriesFlushedAt: e.seriesFlushedAt,
    marketsAt: e.marketsAt,
    sources: e.snapshot?.sources ?? [],
    note: e.note,
  }
}

function statusOf(rt: Runtime, engine: Engine): MarketStatus {
  if (engine.mode === 'sample') return 'sample'
  if (!rt.last) return 'pending'
  if (rt.def.status === 'halted' || rt.last.freshness === 'halted') return 'halted'
  return 'active'
}

function fundingView(rt: Runtime, now: number): FundingView | null {
  const f = rt.last?.funding
  if (!f) return null
  return { rate: f.rate, coverage: f.coverage, capped: f.capped, nextAt: nextFundingAt(now, rt.def.perp.fundingIntervalHours), legs: f.legs }
}

/**
 * Keeps the provider's 15-minute closes of a few markets fresh per tick (every market within a minute, each
 * at most every fifteen minutes), so the 24h statistics cover a day before the engine's own ring does.
 */
async function refreshDerived(engine: Engine, now: number): Promise<void> {
  const due = [...engine.runtimes.values()].filter((rt) => rt.ledger.compositions.length > 0 && (!rt.derived15m || now - rt.derived15m.at > DERIVED_REFRESH_MS)).sort((a, b) => (a.derived15m?.at ?? 0) - (b.derived15m?.at ?? 0)).slice(0, DERIVED_PER_TICK)
  await Promise.all(
    due.map(async (rt) => {
      try {
        rt.derived15m = { candles: fromPoints(await derivedPoints(rt, '15m'), '15m', true), at: now }
      } catch (error) {
        rt.derived15m = { candles: rt.derived15m?.candles ?? [], at: now }
        console.warn(`[index-markets] ${rt.def.id}: provider 15m history unavailable:`, error instanceof Error ? error.message : error)
      }
    }),
  )
}

let derivedInflight: Promise<void> | null = null

/** Runs the provider refresh after the response (or in the background on a long-lived server), never on the request's path. */
function scheduleDerived(engine: Engine, now: number): void {
  if (derivedInflight) return
  const run = () => {
    derivedInflight = refreshDerived(engine, now).finally(() => {
      derivedInflight = null
    })
    return derivedInflight
  }
  try {
    after(run)
  } catch {
    void run()
  }
}

/** 24h statistics: from the 15-minute candles (engine ring over provider closes) when they reach back a day, else against the previous daily close. */
function dayStats(rt: Runtime, now: number): { change24h: number | null; high24h: number | null; low24h: number | null } {
  const mark = rt.last?.value ?? null
  const s = stats24h(mergeCandles(rt.rings['15m'], rt.derived15m?.candles ?? []), '15m', now, mark)
  if (s.valueAgo !== null) return { change24h: s.change24h, high24h: s.high24h, low24h: s.low24h }
  const ago = closeAt(rt.rings['1d'], now - DAY_MS, '1d')
  return { change24h: ago && mark ? (mark / ago - 1) * 100 : null, high24h: s.high24h, low24h: s.low24h }
}

function summarize(rt: Runtime, engine: Engine, now: number): IndexMarketSummary {
  const def = rt.def
  const last = rt.last
  const current = compositionAt(rt.ledger.compositions, now)
  const narrative = engine.snapshot?.narratives.find((n) => n.id === def.narrativeId) ?? null
  let volume = 0
  let volumeSeen = false
  let oi = 0
  let coverage = 0
  for (const [id, w] of Object.entries(last?.weights ?? {})) {
    const a = engine.assets.get(id)
    if (a) {
      volume += w * a.volume24h
      volumeSeen = true
    }
    const venue = PERP_OF[id]
    const p = venue ? engine.perps.get(venue) : undefined
    if (p) {
      oi += w * p.openInterestUsd
      coverage += w
    }
  }
  const day = dayStats(rt, now)
  const spark = rt.rings['1h'].length >= 12 ? sparkOf(rt.rings['1h'], 24) : rt.derived15m && rt.derived15m.candles.length >= 24 ? sparkOf(aggregate(rt.derived15m.candles, '1h'), 24) : sparkOf(rt.rings['1d'], 24)
  const notes = [...(last?.notes ?? [])]
  if (rt.pending) notes.push(rt.pending)
  if (rt.error) notes.push(`last tick: ${rt.error}`)
  return {
    id: def.id,
    symbol: def.symbol,
    perpSymbol: def.perp.symbol,
    name: def.name,
    category: def.category,
    narrativeId: def.narrativeId,
    description: def.description,
    status: statusOf(rt, engine),
    freshness: last?.freshness ?? (engine.mode === 'sample' ? 'sample' : 'halted'),
    price: last ? round(last.value, 4) : null,
    asOf: last?.asOf ?? null,
    change24h: day.change24h,
    high24h: day.high24h,
    low24h: day.low24h,
    constituentVolume24h: volumeSeen ? volume : null,
    venueOpenInterestUsd: coverage > 0 ? oi : null,
    venueCoverage: coverage,
    assetCount: def.methodology.constituents.length,
    eligibleCount: current ? Object.keys(current.units).length : 0,
    narrativeScore: narrative?.score ?? null,
    classification: narrative?.classification ?? null,
    funding: fundingView(rt, now),
    spark,
    version: def.methodology.version,
    weighting: def.methodology.weighting,
    schedule: def.methodology.rebalance,
    nextRebalanceAt: current ? nextDue(def.methodology.rebalance.schedule, current.effectiveAt) : null,
    lastRebalanceAt: current?.effectiveAt ?? null,
    maxLeverage: def.perp.maxLeverage,
    notes,
  }
}

function dailyPoints(rt: Runtime): IndexPoint[] {
  return rt.rings['1d'].map((c) => ({ t: c.time * 1000, value: c.close }))
}

function statsOf(rt: Runtime, now: number): IndexStats {
  const points = dailyPoints(rt)
  const last = rt.last
  if (last) points.push({ t: now, value: last.value })
  const first = rt.ledger.compositions[0] ?? null
  const inceptionAt = first ? first.effectiveAt : null
  const monthly = points.filter((p) => p.t >= now - 30 * DAY_MS)
  const conc = concentration(last?.weights ?? {})
  return {
    return24h: dayStats(rt, now).change24h,
    return7d: returnOverPct(points, now - 7 * DAY_MS),
    return30d: returnOverPct(points, now - 30 * DAY_MS),
    returnInception: first && last ? (last.value / first.indexValue - 1) * 100 : null,
    volatility30d: annualisedVolatility(monthly, 365),
    drawdownInception: drawdown(points),
    hhi: conc.hhi,
    effectiveN: conc.effectiveN,
    largest: conc.largest,
    inceptionAt,
    daysLive: inceptionAt ? Math.floor((now - inceptionAt) / DAY_MS) : null,
  }
}

function detail(rt: Runtime, engine: Engine, now: number): IndexMarketDetail {
  const summary = summarize(rt, engine, now)
  const def = rt.def
  const current = compositionAt(rt.ledger.compositions, now)
  const last = rt.last
  const composition: ConstituentView[] = def.methodology.constituents.map((id) => {
    const meta = META[id]
    const a = engine.assets.get(id)
    const q = last?.quotes[id]
    const venue = PERP_OF[id] ?? null
    const p = venue ? engine.perps.get(venue) : undefined
    return {
      id,
      symbol: meta?.symbol ?? a?.symbol.toUpperCase() ?? id.toUpperCase(),
      name: meta?.name ?? a?.name ?? id,
      image: a?.image ?? meta?.image ?? null,
      weight: last?.weights[id] ?? 0,
      targetWeight: current?.weights[id] ?? 0,
      units: current?.units[id] ?? 0,
      price: q?.price ?? null,
      source: q?.source ?? null,
      priceAt: q?.at ?? null,
      stale: q?.stale ?? true,
      aged: q?.aged ?? false,
      change24h: a?.change24h ?? null,
      volume24h: a?.volume24h ?? null,
      marketCap: a?.marketCap ?? null,
      perp: venue,
      venueMark: p?.mark ?? null,
      venueFunding: p?.funding ?? null,
    }
  })
  composition.sort((x, y) => y.weight - x.weight || y.targetWeight - x.targetWeight)
  const replication = composition.filter((c) => c.perp && c.weight > 0).map((c) => ({ id: c.id, symbol: c.symbol, venueSymbol: c.perp as string, weight: c.weight, mark: c.venueMark }))
  return {
    ...summary,
    definition: def,
    composition,
    current,
    excluded: current?.excluded ?? [],
    rebalances: [...rt.ledger.rebalances].sort((a, b) => b.at - a.at).slice(0, 30),
    rebalanceCount: rt.ledger.rebalances.length,
    nextRebalance: nextRebalance(def, current, last?.weights ?? {}),
    fundingHistory: rt.ledger.funding.slice(-168),
    fundingSummary: fundingSummary(rt.ledger.funding),
    stats: statsOf(rt, now),
    backfillNotes: rt.backfillNotes,
    replication,
  }
}

/* ------------------------------------------------------------------ public reads */
export async function getIndexMarkets(): Promise<IndexMarketsResponse> {
  const engine = await runTick()
  const now = Date.now()
  return { at: now, engine: engineStatus(), markets: INDEX_DEFINITIONS.map((def) => summarize(runtimeOf(engine, def), engine, now)) }
}

export async function getIndexMarket(id: string): Promise<IndexMarketResponse | null> {
  const def = indexDefinition(id)
  if (!def) return null
  const engine = await runTick()
  return { at: Date.now(), engine: engineStatus(), market: detail(runtimeOf(engine, def), engine, Date.now()) }
}

export async function getIndexFunding(id: string): Promise<IndexFundingResponse | null> {
  const def = indexDefinition(id)
  if (!def) return null
  const engine = await runTick()
  const rt = runtimeOf(engine, def)
  return { market: def.id, perpSymbol: def.perp.symbol, records: rt.ledger.funding.slice(-168), summary: fundingSummary(rt.ledger.funding), current: fundingView(rt, Date.now()), at: Date.now() }
}

/** Constituent closes at one period, valued against the recorded compositions. Cached per market and period. */
async function derivedPoints(rt: Runtime, period: Exclude<ChartPeriod, '1d'>): Promise<IndexPoint[]> {
  const span = period === '1h' ? 168 : period === '15m' ? 192 : 288
  const ttl = period === '1h' ? 1_800_000 : 600_000
  const r = await cached(`idx:chart:${rt.def.id}:${period}`, ttl, async () => {
    const history = await fetchPriceChart(rt.def.methodology.constituents, span, period)
    const interval: Interval = period
    const byBucket = new Map<number, Record<string, number>>()
    for (const [id, points] of Object.entries(history)) {
      for (const p of points) {
        if (!(p.p > 0)) continue
        const t = bucketStart(p.t * 1000, interval)
        const row = byBucket.get(t) ?? {}
        row[id] = p.p
        byBucket.set(t, row)
      }
    }
    const rows: PriceRow[] = [...byBucket.entries()].sort((a, b) => a[0] - b[0]).map(([t, prices]) => ({ t, prices }))
    return valueSeries(rt.ledger.compositions, rows)
  })
  return r.value
}

export async function getIndexCandles(id: string, interval: Interval): Promise<IndexCandlesResponse | null> {
  const def = indexDefinition(id)
  if (!def) return null
  const engine = await runTick()
  const rt = runtimeOf(engine, def)
  const ring = rt.rings[interval]
  let derived: Candle[] = []
  let derivedFrom: string | null = null
  const notes: string[] = []
  if (engine.mode !== 'sample' && rt.ledger.compositions.length > 0 && (interval === '1h' || interval === '4h' || interval === '15m')) {
    try {
      const points = await derivedPoints(rt, interval === '15m' ? '15m' : '1h')
      derived = interval === '4h' ? aggregate(fromPoints(points, '1h', true), '4h') : fromPoints(points, interval, true)
      derivedFrom = `DefiLlama ${interval === '15m' ? '15-minute' : 'hourly'} closes of the constituents, valued against the recorded compositions; open = previous close, no intraday range`
    } catch (error) {
      notes.push(`provider history unavailable: ${error instanceof Error ? error.message : 'error'}`)
    }
  }
  if (interval === '1d' || interval === '1w') derivedFrom = rt.backfillNotes.length ? 'daily closes valued against the recorded compositions (seeded when the history was reconstructed); open = previous close' : null
  const candles = mergeCandles(ring, derived)
  const engineFrom = ring.find((c) => c.samples > 1 || c.last % 1000 !== 0)?.time ?? (ring.length && !derivedFrom ? ring[0]?.time ?? null : null)
  if (engine.mode === 'sample') notes.push('SAMPLE: marks come from the recorded development dataset')
  if (candles.length === 0) notes.push(rt.pending ?? 'no candles yet: the engine records a mark every minute while it runs')
  else if (!derivedFrom) notes.push(`recorded by the engine since ${new Date((ring[0]?.time ?? 0) * 1000).toISOString()}`)
  return { market: def.id, interval, candles, engineFrom, derivedFrom, note: notes.join(' · '), at: Date.now() }
}
