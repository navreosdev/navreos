import { describe, expect, it } from 'vitest'

import { cancelOrder, closePosition, equityOf, initialPaperState, liquidationPrice, PAPER, placeOrder, tick, type Marks } from '@/lib/execution/paper'

const marks: Marks = { SOL: { mark: 100, funding: 0.0001 }, BTC: { mark: 50_000, funding: -0.0002 } }
const T0 = Date.UTC(2026, 11, 13, 12, 0, 0)

describe('paper engine', () => {
  it('fills a market order at mark plus slippage, locks margin and charges the taker fee', () => {
    const r = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'long', type: 'market', size: 10, leverage: 5 }, marks, T0)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const px = 100 * (1 + PAPER.defaultSlippage)
    expect(r.order.fillPrice).toBeCloseTo(px, 8)
    const margin = (10 * px) / 5
    const fee = 10 * px * PAPER.takerFee
    expect(r.state.balance).toBeCloseTo(10_000 - margin - fee, 2)
    expect(r.state.positions[0]).toMatchObject({ symbol: 'SOL', side: 'long', size: 10, leverage: 5 })
    expect(r.state.fills[0]!.kind).toBe('open')
  })

  it('uses the book-walked price when one is given', () => {
    const r = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'short', type: 'market', size: 1, leverage: 2, fillPrice: 99.5 }, marks, T0)
    expect(r.ok && r.order.fillPrice).toBe(99.5)
  })

  it('rejects what the rules forbid', () => {
    const s = initialPaperState(T0)
    expect(placeOrder(s, { symbol: 'NOPE', side: 'long', type: 'market', size: 1, leverage: 1 }, marks, T0)).toMatchObject({ ok: false })
    expect(placeOrder(s, { symbol: 'SOL', side: 'long', type: 'market', size: 0.01, leverage: 1 }, marks, T0)).toMatchObject({ ok: false })
    expect(placeOrder(s, { symbol: 'SOL', side: 'long', type: 'market', size: 1, leverage: 99 }, marks, T0)).toMatchObject({ ok: false })
    expect(placeOrder(s, { symbol: 'SOL', side: 'long', type: 'limit', size: 1, leverage: 1 }, marks, T0)).toMatchObject({ ok: false })
    expect(placeOrder(s, { symbol: 'SOL', side: 'long', type: 'market', size: 1, leverage: 1, reduceOnly: true }, marks, T0)).toMatchObject({ ok: false })
    expect(placeOrder(s, { symbol: 'BTC', side: 'long', type: 'market', size: 1, leverage: 1 }, marks, T0)).toMatchObject({ ok: false })
  })

  it('rests a limit order and fills it as a maker when the mark crosses', () => {
    const r = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'long', type: 'limit', size: 10, price: 95, leverage: 5 }, marks, T0)
    expect(r.ok && r.order.status).toBe('open')
    if (!r.ok) return
    const untouched = tick(r.state, marks, T0 + 1000)
    expect(untouched.state.positions.length).toBe(0)
    const crossed = tick(r.state, { ...marks, SOL: { mark: 94, funding: 0 } }, T0 + 2000)
    expect(crossed.state.positions[0]).toMatchObject({ side: 'long', size: 10, entryPrice: 95 })
    expect(crossed.state.fills[0]!.fee).toBeCloseTo(10 * 95 * PAPER.makerFee, 8)
    expect(crossed.events[0]).toMatch(/filled/)
  })

  it('a crossing limit fills at once at the better price', () => {
    const r = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'long', type: 'limit', size: 10, price: 105, leverage: 5 }, marks, T0)
    expect(r.ok && r.order.status).toBe('filled')
    expect(r.ok && r.order.fillPrice).toBe(100)
  })

  it('cancels a resting order', () => {
    const r = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'short', type: 'limit', size: 1, price: 120, leverage: 1 }, marks, T0)
    if (!r.ok) throw new Error('expected ok')
    const s = cancelOrder(r.state, r.order.id, T0 + 1)
    expect(s.orders[0]!.status).toBe('cancelled')
  })

  it('closes, realises PnL and returns the margin', () => {
    const open = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'long', type: 'market', size: 10, leverage: 10, fillPrice: 100 }, marks, T0)
    if (!open.ok) throw new Error('expected ok')
    const close = closePosition(open.state, 'SOL', { ...marks, SOL: { mark: 110, funding: 0 } }, T0 + 1)
    expect(close.ok).toBe(true)
    if (!close.ok) return
    expect(close.state.positions.length).toBe(0)
    const fill = close.state.fills[0]!
    expect(fill.kind).toBe('close')
    expect(fill.realizedPnl).toBeCloseTo((110 * (1 - PAPER.defaultSlippage) - 100) * 10, 6)
    expect(close.state.balance).toBeGreaterThan(10_000)
  })

  it('flips a position when the opposite order is larger', () => {
    const open = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'long', type: 'market', size: 5, leverage: 5, fillPrice: 100 }, marks, T0)
    if (!open.ok) throw new Error('expected ok')
    const flip = placeOrder(open.state, { symbol: 'SOL', side: 'short', type: 'market', size: 8, leverage: 5, fillPrice: 100 }, marks, T0 + 1)
    if (!flip.ok) throw new Error('expected ok')
    expect(flip.state.positions[0]).toMatchObject({ side: 'short', size: 3 })
    expect(flip.state.fills.map((f) => f.kind).sort()).toEqual(['close', 'flip', 'open'])
  })

  it('liquidates when the mark reaches the estimate and loses the margin', () => {
    const open = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'long', type: 'market', size: 10, leverage: 10, fillPrice: 100 }, marks, T0)
    if (!open.ok) throw new Error('expected ok')
    const liq = liquidationPrice('long', 100, 10)
    expect(liq).toBeCloseTo(100 * (1 - 0.1 + PAPER.maintenanceMargin), 8)
    const r = tick(open.state, { ...marks, SOL: { mark: liq - 0.01, funding: 0 } }, T0 + 1)
    expect(r.state.positions.length).toBe(0)
    expect(r.state.fills[0]).toMatchObject({ kind: 'liquidation', realizedPnl: -open.state.positions[0]!.margin })
    expect(r.events[0]).toMatch(/LIQUIDATION/)
  })

  it('settles funding once per hour in the right direction', () => {
    const open = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'long', type: 'market', size: 10, leverage: 2, fillPrice: 100 }, marks, T0)
    if (!open.ok) throw new Error('expected ok')
    const same = tick(open.state, marks, T0 + 30 * 60_000)
    expect(same.state.funding.length).toBe(0)
    const later = tick(open.state, marks, T0 + 2 * 3_600_000)
    expect(later.state.funding.length).toBe(1)
    // longs pay when funding is positive: balance falls
    expect(later.state.balance).toBeLessThan(open.state.balance)
    expect(later.state.funding[0]!.amount).toBeCloseTo(-(10 * 100 * 0.0001 * 2), 6)
    const again = tick(later.state, marks, T0 + 2 * 3_600_000 + 1000)
    expect(again.state.funding.length).toBe(1)
  })

  it('reports equity from balance, margin and unrealised pnl', () => {
    const open = placeOrder(initialPaperState(T0), { symbol: 'SOL', side: 'short', type: 'market', size: 10, leverage: 5, fillPrice: 100 }, marks, T0)
    if (!open.ok) throw new Error('expected ok')
    const eq = equityOf(open.state, { ...marks, SOL: { mark: 90, funding: 0 } })
    expect(eq.unrealized).toBeCloseTo(100, 6)
    expect(eq.marginUsed).toBeCloseTo(200, 6)
    expect(eq.equity).toBeCloseTo(open.state.balance + 200 + 100, 6)
  })
})
