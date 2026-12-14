import { z } from 'zod'

import { dec } from '@/lib/market-data/pacifica/types'

/** Raw Pacifica account payloads, validated before anything is shown or planned. Decimal fields arrive as strings. */
const ms = z.number().int().nonnegative()

export const accountSchema = z.object({
  balance: dec,
  fee_level: z.number().optional(),
  maker_fee: dec,
  taker_fee: dec,
  account_equity: dec,
  available_to_spend: dec,
  available_to_withdraw: dec,
  pending_balance: dec,
  total_margin_used: dec,
  cross_mmr: dec,
  cross_account_equity: dec.nullable().optional(),
  positions_count: z.number().optional(),
  orders_count: z.number().optional(),
  updated_at: ms.optional(),
})
export type RawAccount = z.infer<typeof accountSchema>

export const positionSchema = z.object({
  symbol: z.string(),
  side: z.enum(['bid', 'ask']),
  amount: dec,
  entry_price: dec,
  margin: dec.nullable().optional(),
  funding: dec.nullable().optional(),
  isolated: z.boolean(),
  liquidation_price: dec.nullable().optional(),
  created_at: ms.optional(),
})
export type RawPosition = z.infer<typeof positionSchema>

export const openOrderSchema = z.object({
  order_id: z.number().int().nonnegative(),
  client_order_id: z.string().nullable().optional(),
  symbol: z.string(),
  side: z.enum(['bid', 'ask']),
  price: dec,
  initial_amount: dec,
  filled_amount: dec,
  cancelled_amount: dec,
  stop_price: dec.nullable().optional(),
  order_type: z.string(),
  reduce_only: z.boolean(),
  created_at: ms,
})
export type RawOpenOrder = z.infer<typeof openOrderSchema>

export const settingsSchema = z.object({
  margin_settings: z.array(z.object({ symbol: z.string(), isolated: z.boolean(), leverage: z.number().int().positive() })),
})
export type RawSettings = z.infer<typeof settingsSchema>

export const tradeHistorySchema = z.object({
  history_id: z.number(),
  // Null on fills that no order of the account caused, such as liquidations and settlements.
  order_id: z.number().nullable().optional(),
  symbol: z.string(),
  amount: dec,
  price: dec,
  entry_price: dec.nullable().optional(),
  fee: dec,
  pnl: dec.nullable().optional(),
  event_type: z.string(),
  side: z.string(),
  created_at: ms,
  cause: z.string().optional(),
})
export type RawTradeHistory = z.infer<typeof tradeHistorySchema>

export const orderHistorySchema = z.object({
  order_id: z.number(),
  client_order_id: z.string().nullable().optional(),
  symbol: z.string(),
  side: z.enum(['bid', 'ask']),
  initial_price: dec.nullable().optional(),
  average_filled_price: dec.nullable().optional(),
  amount: dec,
  filled_amount: dec,
  order_status: z.string(),
  order_type: z.string(),
  stop_price: dec.nullable().optional(),
  reduce_only: z.boolean(),
  reason: z.string().nullable().optional(),
  created_at: ms,
  updated_at: ms,
})
export type RawOrderHistory = z.infer<typeof orderHistorySchema>

export const fundingHistorySchema = z.object({ history_id: z.number(), symbol: z.string(), side: z.string(), amount: dec, payout: dec, rate: dec, created_at: ms })
export type RawFundingHistory = z.infer<typeof fundingHistorySchema>

/** Leverage and margin mode the account set per venue symbol; markets not listed use the venue default (max leverage, cross). */
export type LeverageSettings = Record<string, { leverage: number; isolated: boolean }>

export interface AccountBundle {
  /** Null when the wallet has never deposited: Pacifica knows no account for it. */
  account: RawAccount | null
  positions: RawPosition[]
  orders: RawOpenOrder[]
  settings: LeverageSettings
}

/** Pacifica's smallest first deposit, which is what registers a wallet with the venue. */
export const PACIFICA_MIN_DEPOSIT_USDC = 10
/** Maintenance margin is half of the initial margin at a market's maximum leverage (Pacifica docs, Liquidations). */
export const PACIFICA_MAINTENANCE_SHARE = 0.5
