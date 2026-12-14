'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { adjustBalance, cancelOrder, closePosition, initialPaperState, placeOrder, tick, type Marks, type OrderRequest, type PaperState } from '@/lib/execution/paper'

/**
 * The paper account for INDEX perpetuals: separate from the single-asset paper account, with its own 10,000
 * virtual USDC, so a basket position never mixes with a venue-mark position. Marks carry each market's own
 * contract terms (leverage cap, maintenance margin, fees, notional limits) and halt flag.
 */
interface IndexPaperStore {
  account: PaperState
  log: { at: number; text: string }[]
  lastResult: { ok: boolean; text: string; at: number } | null
  place: (req: OrderRequest, marks: Marks) => boolean
  cancel: (orderId: string) => void
  close: (symbol: string, marks: Marks, size?: number) => boolean
  onMarks: (marks: Marks) => void
  deposit: (amount: number) => void
  reset: () => void
}

const say = (log: IndexPaperStore['log'], text: string, at: number) => [{ at, text }, ...log].slice(0, 200)

export const useIndexPaper = create<IndexPaperStore>()(
  persist(
    (set, get) => ({
      account: initialPaperState(0),
      log: [],
      lastResult: null,
      place: (req, marks) => {
        const now = Date.now()
        const r = placeOrder(get().account, req, marks, now)
        if (!r.ok) {
          set((s) => ({ lastResult: { ok: false, text: r.reason, at: now }, log: say(s.log, `rejected: ${r.reason}`, now) }))
          return false
        }
        const text = r.order.status === 'filled' ? `${r.order.side} ${r.order.size} ${r.order.symbol} filled at ${r.order.fillPrice?.toFixed(2)} (paper index)` : `limit ${r.order.side} ${r.order.size} ${r.order.symbol} at ${r.order.price} resting (paper index)`
        set((s) => ({ account: r.state, lastResult: { ok: true, text, at: now }, log: say(s.log, text, now) }))
        return true
      },
      cancel: (orderId) => {
        const now = Date.now()
        set((s) => ({ account: cancelOrder(s.account, orderId, now), log: say(s.log, `order ${orderId.slice(-5)} cancelled`, now) }))
      },
      close: (symbol, marks, size) => {
        const now = Date.now()
        const r = closePosition(get().account, symbol, marks, now, size)
        if (!r.ok) {
          set((s) => ({ lastResult: { ok: false, text: r.reason, at: now }, log: say(s.log, `close rejected: ${r.reason}`, now) }))
          return false
        }
        const text = `closed ${r.order.size} ${symbol} at ${r.order.fillPrice?.toFixed(2)} (paper index)`
        set((s) => ({ account: r.state, lastResult: { ok: true, text, at: now }, log: say(s.log, text, now) }))
        return true
      },
      onMarks: (marks) => {
        const now = Date.now()
        const r = tick(get().account, marks, now)
        if (r.state === get().account && r.events.length === 0) return
        set((s) => ({ account: r.state, log: r.events.reduce((l, e) => say(l, e, now), s.log) }))
      },
      deposit: (amount) => set((s) => ({ account: adjustBalance(s.account, amount), log: say(s.log, `${amount >= 0 ? 'deposit' : 'withdraw'} ${Math.abs(amount)} virtual USDC`, Date.now()) })),
      reset: () => set({ account: initialPaperState(Date.now()), log: [{ at: Date.now(), text: 'index paper account reset to 10,000 virtual USDC' }], lastResult: null }),
    }),
    { name: 'navreos:index-paper:v1', skipHydration: true, partialize: (s) => ({ account: s.account, log: s.log.slice(0, 50) }) },
  ),
)
