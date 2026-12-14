/**
 * PAPER TRADING ENGINE. Every order here is virtual: balances, fills, positions and PnL live in the
 * visitor's browser and never touch a venue or a chain. Fills use the market's live mark price so the
 * numbers are honest about the market, while the assumptions below (fees, slippage, maintenance margin)
 * are the engine's own and are printed next to the results. A market may carry its own contract terms
 * (leverage cap, maintenance margin, fees, notional limits); without them the defaults apply.
 */
export const PAPER = {
  startingBalance: 10_000,
  takerFee: 0.0005,
  makerFee: 0.0002,
  /** Assumed market-order slippage when no book is available (fraction). */
  defaultSlippage: 0.0005,
  /** Maintenance margin as a fraction of notional: half the initial margin at 20x. */
  maintenanceMargin: 0.025,
  maxLeverage: 50,
  minNotional: 10,
} as const

export type Side = 'long' | 'short'
export type OrderType = 'market' | 'limit'

/** Contract terms of one market, when the market publishes its own. */
export interface MarketSpec {
  maxLeverage: number
  maintenanceMargin: number
  minNotional: number
  maxOrderNotional?: number | null
  maxPositionNotional?: number | null
  takerFee: number
  makerFee: number
  /** Simulated market-order impact when no book is available (fraction). */
  slippage?: number
}

export interface PaperPosition {
  id: string
  symbol: string
  side: Side
  size: number
  entryPrice: number
  leverage: number
  /** Isolated margin locked for the position (USD). */
  margin: number
  openedAt: number
  fundingPaid: number
  /** Maintenance margin rate the position was opened under; the default rate when absent. */
  mmr?: number
}

export interface PaperOrder {
  id: string
  symbol: string
  side: Side
  type: OrderType
  size: number
  price: number | null
  leverage: number
  reduceOnly: boolean
  status: 'open' | 'filled' | 'cancelled' | 'rejected'
  createdAt: number
  resolvedAt: number | null
  fillPrice: number | null
  note: string | null
}

export interface PaperFill {
  id: string
  orderId: string | null
  symbol: string
  side: Side
  size: number
  price: number
  fee: number
  realizedPnl: number
  kind: 'open' | 'close' | 'liquidation' | 'flip'
  at: number
}

export interface PaperFunding {
  id: string
  symbol: string
  side: Side
  rate: number
  amount: number
  at: number
}

export interface PaperState {
  version: 1
  balance: number
  positions: PaperPosition[]
  orders: PaperOrder[]
  fills: PaperFill[]
  funding: PaperFunding[]
  lastFundingHour: Record<string, number>
  createdAt: number
  /** Deposits + withdrawals of virtual balance, for the net-PnL line. */
  contributed: number
}

export interface OrderRequest {
  symbol: string
  side: Side
  type: OrderType
  size: number
  price?: number | null
  leverage: number
  reduceOnly?: boolean
  /** Known fill price for market orders (book-walked), else mark ± default slippage. */
  fillPrice?: number | null
}

export interface MarketMark {
  mark: number
  /** Hourly funding rate (fraction); positive = longs pay. */
  funding: number
  /** The market's own contract terms; the engine defaults apply without them. */
  spec?: MarketSpec
  /** A halted market accepts reduce-only orders and nothing else. */
  halted?: boolean
}

export type Marks = Record<string, MarketMark>

export interface Rejection {
  ok: false
  reason: string
}

export interface Accepted {
  ok: true
  state: PaperState
  order: PaperOrder
}

export interface ResolvedSpec {
  maxLeverage: number
  maintenanceMargin: number
  minNotional: number
  maxOrderNotional: number | null
  maxPositionNotional: number | null
  takerFee: number
  makerFee: number
  slippage: number
}

/** The terms that apply to a market: its own when it has them, the engine defaults otherwise. */
export function specOf(m: MarketMark | undefined): ResolvedSpec {
  return {
    maxLeverage: m?.spec?.maxLeverage ?? PAPER.maxLeverage,
    maintenanceMargin: m?.spec?.maintenanceMargin ?? PAPER.maintenanceMargin,
    minNotional: m?.spec?.minNotional ?? PAPER.minNotional,
    maxOrderNotional: m?.spec?.maxOrderNotional ?? null,
    maxPositionNotional: m?.spec?.maxPositionNotional ?? null,
    takerFee: m?.spec?.takerFee ?? PAPER.takerFee,
    makerFee: m?.spec?.makerFee ?? PAPER.makerFee,
    slippage: m?.spec?.slippage ?? PAPER.defaultSlippage,
  }
}

export function initialPaperState(now: number): PaperState {
  return { version: 1, balance: PAPER.startingBalance, positions: [], orders: [], fills: [], funding: [], lastFundingHour: {}, createdAt: now, contributed: PAPER.startingBalance }
}

const uid = (prefix: string, now: number) => `${prefix}-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export function unrealizedPnl(p: PaperPosition, mark: number): number {
  return (mark - p.entryPrice) * p.size * (p.side === 'long' ? 1 : -1)
}

/** Liquidation estimate for an isolated position: where the loss eats the margin down to maintenance. */
export function liquidationPrice(side: Side, entry: number, leverage: number, mmr: number = PAPER.maintenanceMargin): number {
  const im = 1 / leverage
  return side === 'long' ? entry * (1 - im + mmr) : entry * (1 + im - mmr)
}

export const positionMmr = (p: PaperPosition): number => p.mmr ?? PAPER.maintenanceMargin

export function equityOf(state: PaperState, marks: Marks): { equity: number; unrealized: number; marginUsed: number; free: number } {
  let unrealized = 0
  let marginUsed = 0
  for (const p of state.positions) {
    const m = marks[p.symbol]
    if (m) unrealized += unrealizedPnl(p, m.mark)
    marginUsed += p.margin
  }
  return { equity: state.balance + marginUsed + unrealized, unrealized, marginUsed, free: state.balance }
}

/** Every rule an order must pass. Returns the reason it fails, or null. */
export function validate(req: OrderRequest, state: PaperState, marks: Marks): string | null {
  const m = marks[req.symbol]
  if (!m) return `No mark price for ${req.symbol}.`
  const spec = specOf(m)
  if (!Number.isFinite(req.size) || req.size <= 0) return 'Size must be a positive number.'
  if (!Number.isInteger(req.leverage) || req.leverage < 1 || req.leverage > spec.maxLeverage) return `Leverage is a whole number from 1 to ${spec.maxLeverage}.`
  if (req.type === 'limit' && (!req.price || !Number.isFinite(req.price) || req.price <= 0)) return 'A limit order needs a price.'
  if (m.halted && !req.reduceOnly) return `${req.symbol} is halted: only reduce-only orders are accepted until its prices are fresh again.`
  const ref = req.type === 'limit' ? (req.price as number) : m.mark
  const notional = req.size * ref
  if (!req.reduceOnly && notional < spec.minNotional) return `Smallest order is ${spec.minNotional} USDC of notional.`
  if (spec.maxOrderNotional !== null && notional > spec.maxOrderNotional) return `Largest order is ${spec.maxOrderNotional.toLocaleString('en-US')} USDC of notional.`
  const pos = state.positions.find((p) => p.symbol === req.symbol)
  if (req.reduceOnly) {
    if (!pos || pos.side === req.side) return `Reduce-only needs an open ${req.side === 'long' ? 'short' : 'long'} ${req.symbol} position.`
    if (req.size > pos.size + 1e-12) return `The position is ${pos.size} ${req.symbol}; a reduce-only order cannot be larger.`
  } else if (spec.maxPositionNotional !== null) {
    const after = pos ? (pos.side === req.side ? pos.size + req.size : Math.max(0, req.size - pos.size)) : req.size
    if (after * ref > spec.maxPositionNotional) return `The position would exceed ${spec.maxPositionNotional.toLocaleString('en-US')} USDC of notional.`
  }
  return null
}

/** Places an order. Market orders fill at once; limit orders rest until `tick` crosses them. */
export function placeOrder(state: PaperState, req: OrderRequest, marks: Marks, now: number): Accepted | Rejection {
  const reason = validate(req, state, marks)
  if (reason) return { ok: false, reason }
  const m = marks[req.symbol] as MarketMark
  const spec = specOf(m)
  const order: PaperOrder = { id: uid('ord', now), symbol: req.symbol, side: req.side, type: req.type, size: req.size, price: req.type === 'limit' ? (req.price as number) : null, leverage: req.leverage, reduceOnly: req.reduceOnly ?? false, status: 'open', createdAt: now, resolvedAt: null, fillPrice: null, note: null }
  if (req.type === 'limit') {
    const mark = m.mark
    const crosses = req.side === 'long' ? (req.price as number) >= mark : (req.price as number) <= mark
    if (crosses) {
      // a limit that crosses the book fills now, as a taker, at the better of mark and the limit
      const px = req.side === 'long' ? Math.min(mark, req.price as number) : Math.max(mark, req.price as number)
      return settle(state, order, px, spec.takerFee, now, spec)
    }
    const margin = (req.size * (req.price as number)) / req.leverage
    if (!order.reduceOnly && margin > state.balance) return { ok: false, reason: `Needs ${margin.toFixed(2)} USDC of margin; ${state.balance.toFixed(2)} is free.` }
    return { ok: true, state: { ...state, orders: [order, ...state.orders] }, order }
  }
  const px = req.fillPrice && req.fillPrice > 0 ? req.fillPrice : m.mark * (1 + spec.slippage * (req.side === 'long' ? 1 : -1))
  return settle(state, order, px, spec.takerFee, now, spec)
}

/** Applies a fill to the account: opens, adds to, reduces, closes or flips the position in that market. */
function settle(state: PaperState, order: PaperOrder, price: number, feeRate: number, now: number, spec: ResolvedSpec): Accepted | Rejection {
  let balance = state.balance
  const positions = state.positions.map((p) => ({ ...p }))
  const fills: PaperFill[] = []
  const existing = positions.find((p) => p.symbol === order.symbol)
  let remaining = order.size
  const fee = (size: number) => size * price * feeRate

  if (existing && existing.side !== order.side) {
    const closeSize = Math.min(existing.size, remaining)
    const pnl = (price - existing.entryPrice) * closeSize * (existing.side === 'long' ? 1 : -1)
    const marginBack = existing.margin * (closeSize / existing.size)
    const f = fee(closeSize)
    balance += marginBack + pnl - f
    fills.push({ id: uid('fill', now), orderId: order.id, symbol: order.symbol, side: order.side, size: closeSize, price, fee: f, realizedPnl: pnl, kind: 'close', at: now })
    existing.size -= closeSize
    existing.margin -= marginBack
    remaining -= closeSize
    if (existing.size <= 1e-12) positions.splice(positions.indexOf(existing), 1)
    if (order.reduceOnly) remaining = 0
  }
  if (remaining > 1e-12) {
    const notional = remaining * price
    const margin = notional / order.leverage
    const f = fee(remaining)
    if (margin + f > balance) return { ok: false, reason: `Needs ${(margin + f).toFixed(2)} USDC of margin and fee; ${balance.toFixed(2)} is free.` }
    balance -= margin + f
    const same = positions.find((p) => p.symbol === order.symbol && p.side === order.side)
    if (same) {
      same.entryPrice = (same.entryPrice * same.size + price * remaining) / (same.size + remaining)
      same.size += remaining
      same.margin += margin
      same.leverage = order.leverage
      same.mmr = spec.maintenanceMargin
    } else {
      positions.push({ id: uid('pos', now), symbol: order.symbol, side: order.side, size: remaining, entryPrice: price, leverage: order.leverage, margin, openedAt: now, fundingPaid: 0, mmr: spec.maintenanceMargin })
    }
    fills.push({ id: uid('fill', now), orderId: order.id, symbol: order.symbol, side: order.side, size: remaining, price, fee: f, realizedPnl: 0, kind: existing && existing.side !== order.side ? 'flip' : 'open', at: now })
  }
  const filled: PaperOrder = { ...order, status: 'filled', resolvedAt: now, fillPrice: price }
  const orders = [filled, ...state.orders.filter((o) => o.id !== order.id)]
  return { ok: true, state: { ...state, balance: round2(balance), positions, orders, fills: [...fills, ...state.fills].slice(0, 500) }, order: filled }
}

export function cancelOrder(state: PaperState, orderId: string, now: number): PaperState {
  return { ...state, orders: state.orders.map((o) => (o.id === orderId && o.status === 'open' ? { ...o, status: 'cancelled', resolvedAt: now } : o)) }
}

export function closePosition(state: PaperState, symbol: string, marks: Marks, now: number, size?: number): Accepted | Rejection {
  const pos = state.positions.find((p) => p.symbol === symbol)
  if (!pos) return { ok: false, reason: 'No open position in this market.' }
  const qty = size && size > 0 ? Math.min(size, pos.size) : pos.size
  return placeOrder(state, { symbol, side: pos.side === 'long' ? 'short' : 'long', type: 'market', size: qty, leverage: pos.leverage, reduceOnly: true }, marks, now)
}

/** Advances the account on new marks: resting limits fill, liquidations trigger, hourly funding settles. */
export function tick(state: PaperState, marks: Marks, now: number): { state: PaperState; events: string[] } {
  let next = state
  const events: string[] = []
  // 1. resting limit orders
  for (const order of next.orders.filter((o) => o.status === 'open')) {
    const m = marks[order.symbol]
    if (!m || order.price === null) continue
    const crosses = order.side === 'long' ? m.mark <= order.price : m.mark >= order.price
    if (!crosses) continue
    const spec = specOf(m)
    const result = settle({ ...next, orders: next.orders.filter((o) => o.id !== order.id) }, order, order.price, spec.makerFee, now, spec)
    if (result.ok) {
      next = result.state
      events.push(`limit ${order.side} ${order.size} ${order.symbol} filled at ${order.price}`)
    } else {
      next = { ...next, orders: next.orders.map((o) => (o.id === order.id ? { ...o, status: 'rejected', resolvedAt: now, note: result.reason } : o)) }
      events.push(`limit ${order.symbol} rejected: ${result.reason}`)
    }
  }
  // 2. liquidations
  for (const pos of [...next.positions]) {
    const m = marks[pos.symbol]
    if (!m) continue
    const liq = liquidationPrice(pos.side, pos.entryPrice, pos.leverage, positionMmr(pos))
    const hit = pos.side === 'long' ? m.mark <= liq : m.mark >= liq
    if (!hit) continue
    const loss = -pos.margin
    const fill: PaperFill = { id: uid('fill', now), orderId: null, symbol: pos.symbol, side: pos.side === 'long' ? 'short' : 'long', size: pos.size, price: liq, fee: 0, realizedPnl: loss, kind: 'liquidation', at: now }
    next = { ...next, positions: next.positions.filter((p) => p.id !== pos.id), fills: [fill, ...next.fills].slice(0, 500) }
    events.push(`LIQUIDATION ${pos.symbol} ${pos.side} at ${liq.toFixed(4)}: margin ${pos.margin.toFixed(2)} USDC lost`)
  }
  // 3. hourly funding
  const hour = Math.floor(now / 3_600_000)
  const lastFundingHour = { ...next.lastFundingHour }
  let balance = next.balance
  const funding = [...next.funding]
  const positions = next.positions.map((p) => ({ ...p }))
  for (const pos of positions) {
    const m = marks[pos.symbol]
    if (!m) continue
    const last = lastFundingHour[pos.symbol] ?? Math.floor(pos.openedAt / 3_600_000)
    if (hour <= last) continue
    const hours = Math.min(hour - last, 24)
    const amount = pos.size * m.mark * m.funding * hours * (pos.side === 'long' ? -1 : 1)
    balance += amount
    pos.fundingPaid += amount
    lastFundingHour[pos.symbol] = hour
    funding.unshift({ id: uid('fund', now), symbol: pos.symbol, side: pos.side, rate: m.funding, amount: round4(amount), at: now })
    events.push(`funding ${pos.symbol}: ${amount >= 0 ? '+' : ''}${amount.toFixed(4)} USDC (${hours}h)`)
  }
  if (balance !== next.balance || funding.length !== next.funding.length) next = { ...next, balance: round4(balance), positions, funding: funding.slice(0, 500), lastFundingHour }
  return { state: next, events }
}

export function adjustBalance(state: PaperState, delta: number): PaperState {
  const balance = round2(state.balance + delta)
  if (balance < 0) return state
  return { ...state, balance, contributed: round2(state.contributed + delta) }
}

const round2 = (x: number) => Math.round(x * 100) / 100
const round4 = (x: number) => Math.round(x * 10000) / 10000
