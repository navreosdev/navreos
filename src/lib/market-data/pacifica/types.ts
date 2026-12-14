import { z } from 'zod'

/** Raw Pacifica shapes, validated on both sides of the wire. Decimal fields arrive as strings. */
export const dec = z.string().regex(/^-?\d+(\.\d+)?$/)
const ms = z.number().int().nonnegative()

export const infoRowSchema = z.object({
  symbol: z.string(),
  tick_size: dec,
  lot_size: dec,
  max_leverage: z.number().int().positive(),
  isolated_only: z.boolean(),
  min_order_size: dec,
  max_order_size: dec,
  created_at: ms,
  instrument_type: z.string().optional(),
  base_asset: z.string().optional(),
  execution_modes: z.array(z.string()).optional(),
  funding_rate: dec.optional(),
  next_funding_rate: dec.optional(),
})
export type InfoRow = z.infer<typeof infoRowSchema>

export const priceRowSchema = z.object({
  symbol: z.string(),
  funding: dec,
  next_funding: dec.nullable().optional(),
  mark: dec,
  mid: dec.nullable().optional(),
  oracle: dec,
  open_interest: dec,
  volume_24h: dec,
  yesterday_price: dec,
  timestamp: ms,
})
export type PriceRow = z.infer<typeof priceRowSchema>

const level = z.object({ p: dec, a: dec, n: z.number().optional() })
export const bookSchema = z.object({ s: z.string(), l: z.tuple([z.array(level), z.array(level)]), t: ms.optional() })
export type RawBook = z.infer<typeof bookSchema>

export const restTradeSchema = z.object({ event_type: z.string(), price: dec, amount: dec, side: z.string(), cause: z.string().optional(), created_at: ms })
export type RestTrade = z.infer<typeof restTradeSchema>

export const candleSchema = z.object({ t: ms, T: ms.optional(), s: z.string(), i: z.string(), o: dec, c: dec, h: dec, l: dec, v: dec, n: z.number().optional() })
export type RawCandle = z.infer<typeof candleSchema>

export const fundingRowSchema = z.object({ oracle_price: dec.optional(), funding_rate: dec, next_funding_rate: dec.optional(), created_at: ms })
export type FundingRow = z.infer<typeof fundingRowSchema>

export const envelope = z.object({ success: z.boolean().optional(), data: z.unknown().optional(), error: z.string().nullable().optional(), code: z.number().nullable().optional() })

/** Lists where a malformed row must not hide the rest. */
export function rowsOf<T>(schema: z.ZodType<T>): z.ZodType<T[]> {
  return z.array(z.unknown()).transform((items) => {
    const out: T[] = []
    for (const item of items) {
      const parsed = schema.safeParse(item)
      if (parsed.success) out.push(parsed.data)
    }
    return out
  }) as unknown as z.ZodType<T[]>
}

/** 1000-lot markets: the venue symbol carries a k prefix, the asset does not. */
export const PERP_ALIAS: Record<string, string> = { kBONK: 'BONK', kPEPE: 'PEPE', kSHIB: 'SHIB', kFLOKI: 'FLOKI', kNEIRO: 'NEIRO', kDOGS: 'DOGS', kLUNC: 'LUNC' }
export const baseOf = (venueSymbol: string): string => PERP_ALIAS[venueSymbol] ?? venueSymbol

export const KLINE_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const
export type KlineInterval = (typeof KLINE_INTERVALS)[number]
export const KLINE_MS: Record<KlineInterval, number> = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 }
