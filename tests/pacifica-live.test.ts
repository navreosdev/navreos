import { describe, expect, it } from 'vitest'

import { planLive, type LiveContext } from '@/lib/execution/pacifica/plan'
import { canonicalMessage, parseCanonicalMessage, requestBody, SIGNATURE_WINDOW_MS, sortJsonKeys } from '@/lib/execution/pacifica/signing'
import type { RawAccount, RawOpenOrder, RawPosition } from '@/lib/execution/pacifica/types'
import type { PerpMarket } from '@/lib/market-data/types'

const market: PerpMarket = { symbol: 'SOL', base: 'SOL', tickSize: 0.01, lotSize: 0.01, maxLeverage: 20, isolatedOnly: false, minNotional: 10, maxNotional: 1_000_000, listedAt: 0, mark: 100, mid: 100, oracle: 100, funding: 0, nextFunding: null, openInterest: 0, openInterestUsd: 0, volume24h: 0, yesterdayPrice: 100, change24h: 0, timestamp: 0 }
const account: RawAccount = { balance: '1000', fee_level: 0, maker_fee: '0.00015', taker_fee: '0.0004', account_equity: '1000', available_to_spend: '800', available_to_withdraw: '800', pending_balance: '0', total_margin_used: '200', cross_mmr: '0', cross_account_equity: null, positions_count: 0, orders_count: 0, updated_at: 0 }
const level = (price: number, size: number) => ({ price, size, orders: 1, total: size })
const ctx = (over: Partial<LiveContext> = {}): LiveContext => ({ market, account, positions: [], orders: [], leverage: 5, isolated: false, book: { bids: [level(99.9, 10)], asks: [level(100.1, 10)] }, now: 1_700_000_000_000, clientOrderId: 'cid', ...over })
const long: RawPosition = { symbol: 'SOL', side: 'bid', amount: '1.5', entry_price: '90', margin: '27', funding: '0', isolated: false, liquidation_price: '72.5' }
const resting: RawOpenOrder = { order_id: 7, client_order_id: null, symbol: 'SOL', side: 'bid', price: '95', initial_amount: '1', filled_amount: '0', cancelled_amount: '0', stop_price: null, order_type: 'limit', reduce_only: false, created_at: 1 }

describe('pacifica request signing', () => {
  it('sorts keys at every level into a compact canonical text', () => {
    expect(JSON.stringify(sortJsonKeys({ b: 1, a: { d: [{ z: 1, y: 2 }], c: 2 } }))).toBe('{"a":{"c":2,"d":[{"y":2,"z":1}]},"b":1}')
    const m = canonicalMessage({ timestamp: 1700000000000, expiry_window: 30000, type: 'create_market_order' }, { symbol: 'SOL', side: 'bid', amount: '1', reduce_only: false, slippage_percent: '0.5', client_order_id: 'x' })
    expect(m).toBe('{"data":{"amount":"1","client_order_id":"x","reduce_only":false,"side":"bid","slippage_percent":"0.5","symbol":"SOL"},"expiry_window":30000,"timestamp":1700000000000,"type":"create_market_order"}')
  })

  it('reads a canonical message back and refuses anything else', () => {
    const header = { timestamp: 1700000000000, expiry_window: 30000, type: 'cancel_order' as const }
    const payload = { symbol: 'SOL', order_id: 7 }
    const message = canonicalMessage(header, payload)
    expect(parseCanonicalMessage(message)).toEqual({ header, payload })
    expect(parseCanonicalMessage(message.replace('"order_id":7', '"order_id":8'))).not.toBeNull()
    expect(parseCanonicalMessage(message.replace('"order_id":7', '"order_id":8,"x":1'))).toBeNull()
    expect(parseCanonicalMessage(message.replace('"data"', '"dat"'))).toBeNull()
    expect(parseCanonicalMessage('{"data":{},"expiry_window":30000,"timestamp":1,"type":"withdraw"}')).toBeNull()
    expect(parseCanonicalMessage(JSON.stringify({ type: 'cancel_order', timestamp: 1700000000000, expiry_window: 30000, data: payload }))).toBeNull()
    expect(parseCanonicalMessage('not json')).toBeNull()
  })

  it('posts the signer and the signature next to the header fields and the payload', () => {
    expect(requestBody('acct', 'sig', { timestamp: 1, expiry_window: 2, type: 'update_leverage' }, { symbol: 'SOL', leverage: 10 })).toEqual({ account: 'acct', signature: 'sig', timestamp: 1, expiry_window: 2, symbol: 'SOL', leverage: 10 })
  })
})

describe('planLive orders', () => {
  it('plans a market order with the venue field names and a canonical message', () => {
    const r = planLive(ctx(), { type: 'order', side: 'short', kind: 'market', size: 2.5, price: null, slippagePct: 0.5, reduceOnly: false })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.plan.operation).toBe('create_market_order')
    expect(r.plan.endpoint).toMatch(/\/orders\/create_market$/)
    expect(r.plan.payload).toEqual({ symbol: 'SOL', side: 'ask', amount: '2.50', reduce_only: false, client_order_id: 'cid', slippage_percent: '0.5' })
    expect(r.plan.header).toEqual({ timestamp: 1_700_000_000_000, expiry_window: SIGNATURE_WINDOW_MS, type: 'create_market_order' })
    expect(parseCanonicalMessage(r.plan.message)).toEqual({ header: r.plan.header, payload: r.plan.payload })
    expect(r.plan.lines.find((l) => l.label === 'Estimated fill')?.value).toBe('99.900')
    expect(r.plan.lines.find((l) => l.label === 'Margin reserved')?.value).toBe('$49.95')
    expect(r.plan.summary).toMatch(/Short 2.50 SOL/)
  })

  it('plans a limit order as GTC with the price on the tick', () => {
    const r = planLive(ctx(), { type: 'order', side: 'long', kind: 'limit', size: 1, price: 95.5, slippagePct: 0.5, reduceOnly: false })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.plan.operation).toBe('create_order')
    expect(r.plan.payload).toEqual({ symbol: 'SOL', side: 'bid', amount: '1.00', reduce_only: false, client_order_id: 'cid', price: '95.50', tif: 'GTC' })
    expect(r.plan.warnings).toEqual([])
    const crossing = planLive(ctx(), { type: 'order', side: 'long', kind: 'limit', size: 1, price: 101, slippagePct: 0.5, reduceOnly: false })
    expect(crossing.ok && crossing.plan.warnings.join(' ')).toMatch(/crosses/)
  })

  it('refuses what the venue would refuse, before the wallet is asked', () => {
    const order = (over: Partial<Extract<Parameters<typeof planLive>[1], { type: 'order' }>>) => planLive(ctx(), { type: 'order', side: 'long', kind: 'market', size: 1, price: null, slippagePct: 0.5, reduceOnly: false, ...over })
    expect(order({ size: 0.001 })).toMatchObject({ ok: false, reason: expect.stringMatching(/lots/) })
    expect(order({ size: 0.05 })).toMatchObject({ ok: false, reason: expect.stringMatching(/smallest order/) })
    expect(order({ size: 50 })).toMatchObject({ ok: false, reason: expect.stringMatching(/available to spend/) })
    expect(order({ kind: 'limit', price: null })).toMatchObject({ ok: false, reason: expect.stringMatching(/needs a price/) })
    expect(order({ kind: 'limit', price: 95.555 })).toMatchObject({ ok: false, reason: expect.stringMatching(/ticks/) })
    expect(order({ slippagePct: 0 })).toMatchObject({ ok: false, reason: expect.stringMatching(/Slippage/) })
    expect(order({ reduceOnly: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/Reduce-only/) })
  })

  it('warns when the visible book is thinner than the order', () => {
    const r = planLive(ctx({ book: { bids: [level(99.9, 0.5)], asks: [level(100.1, 0.5)] } }), { type: 'order', side: 'long', kind: 'market', size: 1, price: null, slippagePct: 0.5, reduceOnly: false })
    expect(r.ok && r.plan.warnings.join(' ')).toMatch(/do not cover this size/)
    expect(r.ok && r.plan.lines.find((l) => l.label === 'Estimated fill')?.value).toBe('100.00')
  })
})

describe('planLive position and account actions', () => {
  it('closes a position with a reduce-only market order on the opposite side', () => {
    const r = planLive(ctx({ positions: [long] }), { type: 'close' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.plan.operation).toBe('create_market_order')
    expect(r.plan.payload).toMatchObject({ side: 'ask', amount: '1.50', reduce_only: true, slippage_percent: '1' })
    expect(r.plan.title).toMatch(/reduce/)
    expect(planLive(ctx(), { type: 'close' })).toMatchObject({ ok: false, reason: expect.stringMatching(/no open SOL position/) })
    expect(planLive(ctx({ positions: [long] }), { type: 'close', size: 2 })).toMatchObject({ ok: false })
    const partial = planLive(ctx({ positions: [long] }), { type: 'order', side: 'short', kind: 'market', size: 1, price: null, slippagePct: 0.5, reduceOnly: true })
    expect(partial.ok && partial.plan.payload.reduce_only).toBe(true)
  })

  it('cancels one order or all orders of the market', () => {
    const one = planLive(ctx({ orders: [resting] }), { type: 'cancel', orderId: 7 })
    expect(one.ok && one.plan.operation).toBe('cancel_order')
    expect(one.ok && one.plan.payload).toEqual({ symbol: 'SOL', order_id: 7 })
    expect(planLive(ctx({ orders: [resting] }), { type: 'cancel', orderId: 8 })).toMatchObject({ ok: false })
    const all = planLive(ctx({ orders: [resting, { ...resting, order_id: 9, symbol: 'ETH' }] }), { type: 'cancel-all' })
    expect(all.ok && all.plan.payload).toEqual({ all_symbols: false, exclude_reduce_only: false, symbol: 'SOL' })
    expect(all.ok && all.plan.summary).toMatch(/1 open SOL order/)
    expect(planLive(ctx(), { type: 'cancel-all' })).toMatchObject({ ok: false })
  })

  it('changes leverage within the market limits', () => {
    const r = planLive(ctx(), { type: 'leverage', leverage: 10 })
    expect(r.ok && r.plan.operation).toBe('update_leverage')
    expect(r.ok && r.plan.payload).toEqual({ symbol: 'SOL', leverage: 10 })
    expect(r.ok && r.plan.warnings.length).toBe(1)
    expect(planLive(ctx(), { type: 'leverage', leverage: 5 })).toMatchObject({ ok: false, reason: expect.stringMatching(/already/) })
    expect(planLive(ctx(), { type: 'leverage', leverage: 25 })).toMatchObject({ ok: false, reason: expect.stringMatching(/1 to 20/) })
    expect(planLive(ctx(), { type: 'leverage', leverage: 2.5 })).toMatchObject({ ok: false })
    expect(planLive(ctx({ positions: [long] }), { type: 'leverage', leverage: 3 })).toMatchObject({ ok: false, reason: expect.stringMatching(/raising/) })
    expect(planLive(ctx({ positions: [long] }), { type: 'leverage', leverage: 8 })).toMatchObject({ ok: true })
  })
})
