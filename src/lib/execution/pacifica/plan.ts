import { VENUES } from '@/config/site'
import { liquidationPrice } from '@/lib/execution/paper'
import { formatPrice, formatUsd } from '@/lib/format'
import type { BookLevel } from '@/lib/market-data/pacifica/client'
import type { PerpMarket } from '@/lib/market-data/types'

import { canonicalMessage, OPERATIONS, SIGNATURE_WINDOW_MS, type JsonValue, type Operation, type SignatureHeader } from './signing'
import { PACIFICA_MAINTENANCE_SHARE, type RawAccount, type RawOpenOrder, type RawPosition } from './types'

/**
 * Plans a live Pacifica request for review. Pure: the same context and action give the same plan, so the
 * checks are unit-tested. They give a clear answer before the wallet is asked to sign; Pacifica repeats its
 * own checks when the request arrives and has the last word.
 */
export interface LiveContext {
  market: PerpMarket
  account: RawAccount
  positions: RawPosition[]
  orders: RawOpenOrder[]
  /** Leverage set on the account for this market, or the market maximum (the venue default). */
  leverage: number
  isolated: boolean
  book: { bids: BookLevel[]; asks: BookLevel[] } | null
  /** Milliseconds since epoch, for the signature header. */
  now: number
  clientOrderId: string
}

export type LiveAction =
  | { type: 'order'; side: 'long' | 'short'; kind: 'market' | 'limit'; size: number; price: number | null; slippagePct: number; reduceOnly: boolean }
  | { type: 'close'; size?: number; slippagePct?: number }
  | { type: 'cancel'; orderId: number }
  | { type: 'cancel-all' }
  | { type: 'leverage'; leverage: number }

export interface ReviewLine {
  label: string
  value: string
  hint?: string
}

export interface LivePlan {
  operation: Operation
  endpoint: string
  header: SignatureHeader
  payload: Record<string, JsonValue>
  /** The exact text the wallet signs. */
  message: string
  title: string
  summary: string
  lines: ReviewLine[]
  warnings: string[]
  clientOrderId: string | null
}

export type PlanResult = { ok: true; plan: LivePlan } | { ok: false; reason: string }

export const DEFAULT_CLOSE_SLIPPAGE_PCT = 1

/** Decimal places implied by a step such as 0.001. */
export const decimalsOf = (step: number): number => {
  if (!(step > 0)) return 0
  const text = step.toString()
  if (text.includes('e-')) return Math.min(12, Number(text.split('e-')[1]))
  return Math.min(12, (text.split('.')[1] ?? '').length)
}

/** A quantity as the venue wants it: fixed decimals matching the step, no exponent. */
export const fmtStep = (value: number, step: number): string => value.toFixed(decimalsOf(step))

export const isMultipleOf = (value: number, step: number): boolean => {
  if (!(step > 0)) return true
  const q = value / step
  return Math.abs(q - Math.round(q)) < 1e-6
}

/** Average fill for taking `size` from one side of the book, or null when the visible depth is too thin. */
export function walkBook(levels: BookLevel[], size: number): number | null {
  let remaining = size
  let cost = 0
  for (const l of levels) {
    if (remaining <= 0) break
    const take = Math.min(l.size, remaining)
    cost += take * l.price
    remaining -= take
  }
  return remaining > 1e-12 || size <= 0 ? null : cost / size
}

const line = (label: string, value: string, hint?: string): ReviewLine => ({ label, value, ...(hint ? { hint } : {}) })
const fail = (reason: string): PlanResult => ({ ok: false, reason })

function finish(ctx: LiveContext, operation: Operation, payload: Record<string, JsonValue>, review: { title: string; summary: string; lines: ReviewLine[]; warnings: string[]; clientOrderId: string | null }): PlanResult {
  const header: SignatureHeader = { timestamp: ctx.now, expiry_window: SIGNATURE_WINDOW_MS, type: operation }
  return { ok: true, plan: { operation, endpoint: `${VENUES.pacifica.apiUrl}${OPERATIONS[operation]}`, header, payload, message: canonicalMessage(header, payload), ...review } }
}

const positionOf = (ctx: LiveContext): RawPosition | null => ctx.positions.find((p) => p.symbol === ctx.market.symbol && Number(p.amount) > 0) ?? null

interface OrderInput {
  side: 'long' | 'short'
  kind: 'market' | 'limit'
  size: number
  price: number | null
  slippagePct: number
  reduceOnly: boolean
  closing: boolean
}

function planOrder(ctx: LiveContext, o: OrderInput): PlanResult {
  const m = ctx.market
  const buy = o.side === 'long'
  if (!Number.isFinite(o.size) || o.size <= 0) return fail('Size must be a positive number.')
  if (!isMultipleOf(o.size, m.lotSize)) return fail(`Size moves in lots of ${m.lotSize} ${m.base}.`)
  if (o.kind === 'limit') {
    if (o.price === null || !Number.isFinite(o.price) || o.price <= 0) return fail('A limit order needs a price.')
    if (!isMultipleOf(o.price, m.tickSize)) return fail(`Price moves in ticks of ${m.tickSize}.`)
  }
  if (o.kind === 'market' && (!Number.isFinite(o.slippagePct) || o.slippagePct <= 0 || o.slippagePct > 10)) return fail('Slippage limit is between 0.01% and 10%.')
  const position = positionOf(ctx)
  if (o.reduceOnly) {
    const opposite = position && (position.side === 'bid') !== buy
    if (!opposite) return fail(`Reduce-only needs an open ${buy ? 'short' : 'long'} ${m.symbol} position to shrink. There is none.`)
    if (o.size > Number(position.amount) + 1e-9) return fail(`The position is ${position.amount} ${m.base}; a reduce-only order cannot be larger.`)
  }

  const warnings: string[] = []
  let entry: number
  let entryHint: string
  let taker = true
  if (o.kind === 'market') {
    const walked = ctx.book ? walkBook(buy ? ctx.book.asks : ctx.book.bids, o.size) : null
    entry = walked ?? m.mark
    entryHint = walked ? 'Average over the visible Pacifica book at this size; the fill can differ.' : 'The mark price: the visible book is thinner than this size, so the fill can differ.'
    if (!walked) warnings.push('The visible book levels do not cover this size. The part beyond your slippage limit is cancelled by the venue.')
    const gap = m.oracle > 0 ? Math.abs(entry / m.oracle - 1) * 100 : 0
    if (gap >= 2) warnings.push(`The estimated fill is ${gap.toFixed(1)}% away from the oracle price (${formatPrice(m.oracle)}); the book is thin at this size.`)
  } else {
    entry = o.price as number
    entryHint = 'Your limit price; a fill is at this price or better.'
    const bestAsk = ctx.book?.asks[0]?.price ?? null
    const bestBid = ctx.book?.bids[0]?.price ?? null
    const crosses = buy ? bestAsk !== null && entry >= bestAsk : bestBid !== null && entry <= bestBid
    if (crosses) warnings.push('This price crosses the current book, so the order fills right away as a taker.')
    taker = crosses
  }

  const notional = o.size * entry
  if (!o.reduceOnly && notional < m.minNotional) return fail(`The smallest order on ${m.symbol} is ${formatUsd(m.minNotional, 0)} of notional.`)
  if (notional > m.maxNotional) return fail(`The largest order on ${m.symbol} is ${formatUsd(m.maxNotional, 0)} of notional.`)
  const feeRate = Number(taker ? ctx.account.taker_fee : ctx.account.maker_fee)
  const fee = notional * feeRate
  const margin = notional / ctx.leverage
  const available = Number(ctx.account.available_to_spend)

  const lines: ReviewLine[] = [
    line('Venue', VENUES.pacifica.name, 'The order goes to Pacifica’s order book on Solana.'),
    line('Market', `${m.symbol} · ${m.base}-USDC perpetual`),
    line('Order', `${o.closing ? 'Close' : buy ? 'Long' : 'Short'} · ${o.kind === 'market' ? 'market' : 'limit, GTC'}${o.reduceOnly ? ' · reduce-only' : ''}`),
    line('Size', `${fmtStep(o.size, m.lotSize)} ${m.base}`),
    line(o.kind === 'market' ? 'Estimated fill' : 'Limit price', formatPrice(entry), entryHint),
    line('Notional', formatUsd(notional, 2), 'Size × price, in USDC.'),
  ]
  if (o.kind === 'market') lines.push(line('Slippage limit', `${o.slippagePct.toFixed(2)}%`, 'Sent with the order; Pacifica applies it when the order reaches the book.'))
  lines.push(line('Estimated fee', formatUsd(fee, 4), `${(feeRate * 100).toFixed(3)}% ${taker ? 'taker' : 'maker'} rate of this account, charged by Pacifica on what fills.`))
  if (!o.reduceOnly) {
    lines.push(line('Leverage setting', `${ctx.leverage}x · ${ctx.isolated ? 'isolated' : 'cross'}`, 'Set on your Pacifica account for this market; the venue default is the market maximum, cross margin.'), line('Margin reserved', formatUsd(margin, 2), 'Estimate: notional ÷ leverage.'), line('Available to spend', formatUsd(available, 2), `Reported by Pacifica; about ${formatUsd(Math.max(0, available - margin - fee), 2)} would remain.`))
    if (margin + fee > available) return fail(`Pacifica reports ${formatUsd(available, 2)} available to spend; this order needs about ${formatUsd(margin + fee, 2)} of margin and fee at ${ctx.leverage}x.`)
    const liq = liquidationPrice(o.side, entry, ctx.leverage, PACIFICA_MAINTENANCE_SHARE / m.maxLeverage)
    lines.push(line('Liquidation estimate', formatPrice(liq), `Isolated-margin estimate at ${ctx.leverage}x with maintenance margin ${((PACIFICA_MAINTENANCE_SHARE / m.maxLeverage) * 100).toFixed(2)}% of notional; Pacifica reports the real figure once the position is open.`))
    if (ctx.leverage >= 10) warnings.push(`At ${ctx.leverage}x a ${(100 / ctx.leverage).toFixed(1)}% move against the position equals all the margin reserved for it.`)
  }

  const side = buy ? 'bid' : 'ask'
  const common = { symbol: m.symbol, side, amount: fmtStep(o.size, m.lotSize), reduce_only: o.reduceOnly, client_order_id: ctx.clientOrderId }
  const payload: Record<string, JsonValue> = o.kind === 'market' ? { ...common, slippage_percent: o.slippagePct.toFixed(2).replace(/\.?0+$/, '') || '0' } : { ...common, price: fmtStep(o.price as number, m.tickSize), tif: 'GTC' }
  const verb = o.closing ? 'Close' : buy ? 'Long' : 'Short'
  return finish(ctx, o.kind === 'market' ? 'create_market_order' : 'create_order', payload, {
    title: o.closing ? `reduce ${m.symbol} position` : `review ${m.symbol} order`,
    summary: `${verb} ${fmtStep(o.size, m.lotSize)} ${m.base} on Pacifica ${o.kind === 'limit' ? `at ${formatPrice(entry)}` : 'at market'}`,
    lines,
    warnings,
    clientOrderId: ctx.clientOrderId,
  })
}

/** Decides what to send for one action, or says why nothing can be sent. */
export function planLive(ctx: LiveContext, action: LiveAction): PlanResult {
  const m = ctx.market
  switch (action.type) {
    case 'order':
      return planOrder(ctx, { ...action, closing: false })
    case 'close': {
      const position = positionOf(ctx)
      if (!position) return fail(`There is no open ${m.symbol} position to close.`)
      const held = Number(position.amount)
      const size = action.size ?? held
      if (size > held + 1e-9) return fail(`The position is ${position.amount} ${m.base}.`)
      return planOrder(ctx, { side: position.side === 'bid' ? 'short' : 'long', kind: 'market', size, price: null, slippagePct: action.slippagePct ?? DEFAULT_CLOSE_SLIPPAGE_PCT, reduceOnly: true, closing: true })
    }
    case 'cancel': {
      const order = ctx.orders.find((o) => o.order_id === action.orderId)
      if (!order) return fail('That order is no longer open on Pacifica.')
      if (order.order_type !== 'limit' && order.order_type !== 'market') return fail('Stop and take-profit orders use a different Pacifica request this terminal does not send; cancel it on Pacifica.')
      return finish(ctx, 'cancel_order', { symbol: order.symbol, order_id: order.order_id }, {
        title: 'cancel order',
        summary: `Cancel ${order.symbol} order #${order.order_id} on Pacifica`,
        lines: [line('Venue', VENUES.pacifica.name), line('Order', `${order.symbol} · ${order.side === 'bid' ? 'buy' : 'sell'} · ${order.order_type}`), line('Price', formatPrice(Number(order.price))), line('Size', order.initial_amount, `${order.filled_amount} already filled; a fill that happened stays.`)],
        warnings: [],
        clientOrderId: null,
      })
    }
    case 'cancel-all': {
      const scope = ctx.orders.filter((o) => o.symbol === m.symbol)
      if (scope.length === 0) return fail(`There are no open ${m.symbol} orders to cancel.`)
      return finish(ctx, 'cancel_all_orders', { all_symbols: false, exclude_reduce_only: false, symbol: m.symbol }, {
        title: 'cancel all orders',
        summary: `Cancel ${scope.length} open ${m.symbol} order${scope.length === 1 ? '' : 's'} on Pacifica`,
        lines: [line('Venue', VENUES.pacifica.name), line('Scope', m.symbol), line('Open orders', String(scope.length), 'Includes reduce-only orders.')],
        warnings: [],
        clientOrderId: null,
      })
    }
    case 'leverage': {
      const next = action.leverage
      if (!Number.isInteger(next) || next < 1 || next > m.maxLeverage) return fail(`Leverage for ${m.symbol} is a whole number from 1 to ${m.maxLeverage}.`)
      if (next === ctx.leverage) return fail(`${m.symbol} is already set to ${next}x.`)
      if (positionOf(ctx) && next < ctx.leverage) return fail(`Pacifica only allows raising leverage while a position is open; ${m.symbol} is at ${ctx.leverage}x.`)
      return finish(ctx, 'update_leverage', { symbol: m.symbol, leverage: next }, {
        title: `set ${m.symbol} leverage`,
        summary: `Set ${m.symbol} leverage to ${next}x on Pacifica`,
        lines: [line('Venue', VENUES.pacifica.name), line('Market', m.symbol), line('Leverage', `${ctx.leverage}x → ${next}x`, `Market maximum ${m.maxLeverage}x.`), line('Effect', next > ctx.leverage ? 'less margin per position' : 'more margin per position', 'New orders in this market reserve notional ÷ leverage as margin.')],
        warnings: next > ctx.leverage ? ['Higher leverage reserves less margin, so a smaller price move reaches liquidation.'] : [],
        clientOrderId: null,
      })
    }
  }
}
