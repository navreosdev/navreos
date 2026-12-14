import { z } from 'zod'

/**
 * NAVREOS INDEX MARKETS: the models. One narrative becomes one index (a basket of public assets with a
 * published methodology), and each index is the reference underlying of one perpetual market. The engine
 * never edits a historical record: compositions and rebalance events are appended, never rewritten.
 */

/* ------------------------------------------------------------------ chart intervals */
export const INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'] as const
export type Interval = (typeof INTERVALS)[number]
export const INTERVAL_MS: Record<Interval, number> = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000, '1w': 604_800_000 }
/** Candles of each interval the engine keeps from its own marks. Longer history is reconstructed from provider closes. */
export const RING_SIZE: Record<Interval, number> = { '1m': 360, '5m': 576, '15m': 672, '1h': 720, '4h': 540, '1d': 400, '1w': 200 }
export const isInterval = (s: string): s is Interval => (INTERVALS as readonly string[]).includes(s)

/* ------------------------------------------------------------------ methodology */
export const WEIGHTINGS = ['equal', 'cap', 'volume', 'custom'] as const
export type Weighting = (typeof WEIGHTINGS)[number]
export const WEIGHTING_LABELS: Record<Weighting, string> = { equal: 'Equal weight', cap: 'Market-cap weight', volume: 'Volume weight', custom: 'Custom weight' }

export const SCHEDULES = ['daily', 'weekly', 'monthly'] as const
export type Schedule = (typeof SCHEDULES)[number]

export const CATEGORIES = ['AI', 'DEFI', 'INFRASTRUCTURE', 'CULTURE', 'ECOSYSTEMS', 'ASSETS', 'PRIVACY', 'GAMING'] as const
export type Category = (typeof CATEGORIES)[number]

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const methodologySchema = z.object({
  /** Methodology version. A change in rules creates a new version with its own effective date; history keeps the old one. */
  version: z.number().int().positive(),
  /** UTC date the version applies from (the inception date for version 1). */
  effectiveFrom: isoDate,
  baseValue: z.number().positive(),
  weighting: z.enum(WEIGHTINGS),
  /** CoinGecko ids. Explicit, so that a narrative mapping change never silently changes an index. */
  constituents: z.array(z.string().min(1)).min(2).max(12),
  /** Raw custom weights by id (normalised by the engine). Required for custom weighting. */
  customWeights: z.record(z.string(), z.number().nonnegative()).optional(),
  minWeight: z.number().min(0).max(0.5),
  maxWeight: z.number().min(0.05).max(1),
  /** 24-hour volume floor (USD) for an asset to be eligible at a rebalance. */
  minLiquidityUsd: z.number().nonnegative(),
  rebalance: z.object({ schedule: z.enum(SCHEDULES), thresholdPct: z.number().positive().nullable() }),
  note: z.string(),
})
export type Methodology = z.infer<typeof methodologySchema>

export const perpSpecSchema = z.object({
  symbol: z.string().regex(/^[A-Z0-9]+-PERP$/),
  maxLeverage: z.number().int().min(1).max(50),
  /** Maintenance margin as a fraction of notional. */
  maintenanceMargin: z.number().positive().max(0.5),
  tickSize: z.number().positive(),
  lotSize: z.number().positive(),
  minNotional: z.number().positive(),
  maxOrderNotional: z.number().positive(),
  maxPositionNotional: z.number().positive(),
  takerFee: z.number().nonnegative(),
  makerFee: z.number().nonnegative(),
  fundingIntervalHours: z.number().int().positive(),
  /** Absolute cap on the funding rate per interval (fraction). */
  fundingCapPerInterval: z.number().positive(),
})
export type PerpSpec = z.infer<typeof perpSpecSchema>

export const definitionSchema = z
  .object({
    id: slug,
    symbol: z.string().regex(/^[A-Z0-9]{2,10}$/),
    name: z.string().min(3),
    /** The narrative the index is built from (narrative strength, description, radar link). */
    narrativeId: slug,
    category: z.enum(CATEGORIES),
    description: z.string().min(10),
    methodology: methodologySchema,
    perp: perpSpecSchema,
    status: z.enum(['active', 'halted']),
  })
  .superRefine((d, ctx) => {
    const m = d.methodology
    const n = m.constituents.length
    if (new Set(m.constituents).size !== n) ctx.addIssue({ code: 'custom', message: `${d.id}: duplicate constituent` })
    if (m.minWeight * n > 1 + 1e-9) ctx.addIssue({ code: 'custom', message: `${d.id}: minWeight × constituents exceeds 100%` })
    if (m.weighting === 'custom') {
      const missing = m.constituents.filter((id) => !(m.customWeights && m.customWeights[id] !== undefined))
      if (missing.length) ctx.addIssue({ code: 'custom', message: `${d.id}: custom weights missing for ${missing.join(', ')}` })
    }
    if (d.perp.symbol !== `${d.symbol}-PERP`) ctx.addIssue({ code: 'custom', message: `${d.id}: perp symbol must be ${d.symbol}-PERP` })
    if (d.perp.maintenanceMargin >= 1 / d.perp.maxLeverage) ctx.addIssue({ code: 'custom', message: `${d.id}: maintenance margin must be below the initial margin at max leverage` })
  })
export type IndexMarketDefinition = z.infer<typeof definitionSchema>

/* ------------------------------------------------------------------ records (append-only ledger) */
export const FRESHNESS = ['live', 'stale', 'degraded', 'halted', 'sample'] as const
export type Freshness = (typeof FRESHNESS)[number]

const numRecord = z.record(z.string(), z.number())
const excludedSchema = z.array(z.object({ id: z.string(), reason: z.string() }))
export type Excluded = z.infer<typeof excludedSchema>[number]

/** The basket in force from `effectiveAt`: units of each constituent, the weights and prices they were set with. */
export const compositionSchema = z.object({
  marketId: slug,
  version: z.number().int().positive(),
  effectiveAt: z.number().int().nonnegative(),
  units: numRecord,
  weights: numRecord,
  prices: numRecord,
  indexValue: z.number().positive(),
  reason: z.string(),
  kind: z.enum(['backfill', 'live', 'manual']),
  excluded: excludedSchema,
})
export type Composition = z.infer<typeof compositionSchema>

export const rebalanceEventSchema = z.object({
  /** `${marketId}:${dueKey}`: two instances answering the same due time produce the same id, so the ledger keeps one. */
  id: z.string(),
  marketId: slug,
  version: z.number().int().positive(),
  at: z.number().int().nonnegative(),
  /** The scheduled time this rebalance answers to; null for threshold and manual rebalances. */
  dueAt: z.number().int().nonnegative().nullable(),
  reason: z.string(),
  kind: z.enum(['backfill', 'live', 'manual']),
  before: numRecord,
  after: numRecord,
  prices: numRecord,
  indexValue: z.number().positive(),
  details: z.array(z.string()),
  excluded: excludedSchema,
})
export type RebalanceEvent = z.infer<typeof rebalanceEventSchema>

export const snapshotSchema = z.object({ t: z.number().int(), value: z.number().positive(), asOf: z.number().int(), freshness: z.enum(FRESHNESS) })
export type IndexSnapshot = z.infer<typeof snapshotSchema>

export interface Candle {
  /** Unix seconds, bucket start. */
  time: number
  open: number
  high: number
  low: number
  close: number
  /** Marks that went into the candle (1 for a candle derived from provider closes). */
  samples: number
  /** Millisecond stamp of the last mark applied. */
  last: number
}
/** Stored form: [time, open, high, low, close, samples, last]. */
export const packedCandleSchema = z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number(), z.number()])
export type PackedCandle = z.infer<typeof packedCandleSchema>

export const fundingRecordSchema = z.object({
  marketId: slug,
  at: z.number().int(),
  /** Hour index (floor(at / 1h)) the reading settles. */
  hour: z.number().int(),
  /** Hourly funding rate as a fraction; positive = longs pay. */
  rate: z.number(),
  /** Share of index weight that has a venue market and so contributes a measured rate. */
  coverage: z.number().min(0).max(1),
  legs: z.array(z.object({ id: z.string(), symbol: z.string(), weight: z.number(), rate: z.number() })),
})
export type FundingRecord = z.infer<typeof fundingRecordSchema>

/** Everything the engine keeps for one market in memory. Compositions and events only grow. */
export interface MarketLedger {
  compositions: Composition[]
  rebalances: RebalanceEvent[]
  funding: FundingRecord[]
}

/** Stored compositions and rebalance events (written when an event is added). */
export const ledgerDocumentSchema = z.object({ version: z.literal(1), markets: z.record(z.string(), z.object({ compositions: z.array(compositionSchema), rebalances: z.array(rebalanceEventSchema) })) })
export type LedgerDocument = z.infer<typeof ledgerDocumentSchema>

/** Stored funding readings (written hourly). */
export const fundingDocumentSchema = z.object({ version: z.literal(1), markets: z.record(z.string(), z.array(fundingRecordSchema)) })
export type FundingDocument = z.infer<typeof fundingDocumentSchema>

export const seriesDocumentSchema = z.object({
  version: z.literal(1),
  markets: z.record(z.string(), z.object({ candles: z.record(z.string(), z.array(packedCandleSchema)), snapshots: z.array(snapshotSchema) })),
})
export type SeriesDocument = z.infer<typeof seriesDocumentSchema>

/* ------------------------------------------------------------------ browser-side records */
/** A paper order on an index perpetual (validated when the browser store rehydrates). */
export const indexOrderSchema = z.object({
  id: z.string(),
  symbol: z.string(),
  side: z.enum(['long', 'short']),
  type: z.enum(['market', 'limit']),
  size: z.number().positive(),
  price: z.number().positive().nullable(),
  leverage: z.number().int().positive(),
  reduceOnly: z.boolean(),
  status: z.enum(['open', 'filled', 'cancelled', 'rejected']),
  createdAt: z.number(),
  resolvedAt: z.number().nullable(),
  fillPrice: z.number().nullable(),
  note: z.string().nullable(),
})
export const indexPositionSchema = z.object({
  id: z.string(),
  symbol: z.string(),
  side: z.enum(['long', 'short']),
  size: z.number().positive(),
  entryPrice: z.number().positive(),
  leverage: z.number().int().positive(),
  margin: z.number().nonnegative(),
  openedAt: z.number(),
  fundingPaid: z.number(),
  mmr: z.number().positive().optional(),
})
export const watchlistSchema = z.array(slug).max(40)

/* ------------------------------------------------------------------ wire shapes */
export interface IndexPoint {
  /** Milliseconds. */
  t: number
  value: number
}

export interface ConstituentQuote {
  id: string
  price: number
  /** When the price was observed (ms). */
  at: number
  source: 'pacifica' | 'coingecko' | 'carried' | 'sample'
  stale: boolean
  /** A provider price older than an hour: used, but counted like a carried price for the index freshness. */
  aged?: boolean
}
