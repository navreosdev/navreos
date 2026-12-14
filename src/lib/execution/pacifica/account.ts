'use client'

import { useEffect, useSyncExternalStore } from 'react'

import { createStore } from '@/lib/store'
import { syslog } from '@/lib/syslog'

import { LiveApiError, liveApi, readAccountBundle } from './api'
import type { AccountBundle, RawFundingHistory, RawOrderHistory, RawTradeHistory } from './types'

/**
 * The connected wallet's Pacifica account, read by address and refreshed while a live screen is mounted.
 * One poll every 15 s costs four of the hundred request credits a minute the venue allows a visitor.
 */
export type LiveAccountStatus = 'idle' | 'loading' | 'live' | 'missing' | 'error'

export interface LiveAccountState {
  address: string | null
  bundle: AccountBundle | null
  status: LiveAccountStatus
  error: string | null
  at: number
}

const EMPTY: LiveAccountState = { address: null, bundle: null, status: 'idle', error: null, at: 0 }
const store = createStore<LiveAccountState>(EMPTY)
const POLL_MS = 15_000
let watchers = 0
let timer: ReturnType<typeof setInterval> | null = null
let inflight: Promise<void> | null = null

async function load(address: string): Promise<void> {
  if (inflight) return inflight
  store.set((s) => (s.address === address ? { ...s, status: s.bundle ? s.status : 'loading' } : { address, bundle: null, status: 'loading', error: null, at: 0 }))
  inflight = readAccountBundle(address)
    .then((bundle) => {
      if (store.get().address !== address) return
      const first = store.get().bundle === null
      store.set({ address, bundle, status: bundle.account ? 'live' : 'missing', error: null, at: Date.now() })
      if (first) syslog('venue', bundle.account ? `pacifica account read · equity ${bundle.account.account_equity} USDC · ${bundle.positions.length} positions` : 'pacifica: this wallet has no account yet (no deposit)')
    })
    .catch((e: unknown) => {
      if (store.get().address !== address) return
      const text = e instanceof LiveApiError ? e.message : 'The account could not be read.'
      store.set((s) => ({ ...s, status: s.bundle ? s.status : 'error', error: text }))
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

/** Re-reads the account now (after a signed request was accepted). */
export async function refreshLiveAccount(): Promise<void> {
  const address = store.get().address
  if (address) await load(address)
}

function start(address: string) {
  void load(address)
  if (timer) clearInterval(timer)
  timer = setInterval(() => void load(address), POLL_MS)
}

function stop() {
  if (timer) clearInterval(timer)
  timer = null
}

/** The live account for `address` while `enabled`; idle otherwise. */
export function useLiveAccount(address: string | null, enabled: boolean): LiveAccountState {
  const state = useSyncExternalStore(store.subscribe, store.get, () => EMPTY)
  const key = enabled && address ? address : null
  useEffect(() => {
    if (!key) return
    watchers += 1
    if (store.get().address !== key || watchers === 1) start(key)
    return () => {
      watchers -= 1
      if (watchers === 0) stop()
    }
  }, [key])
  return key && state.address === key ? state : key ? { ...EMPTY, address: key, status: 'loading' } : EMPTY
}

/* ------------------------------------------------------------------ history */
export type HistoryKind = 'fills' | 'orders' | 'funding'

export interface HistoryState<T> {
  rows: T[]
  status: 'idle' | 'loading' | 'live' | 'error'
  error: string | null
  at: number
}

type AnyRow = RawTradeHistory | RawOrderHistory | RawFundingHistory
const histories = new Map<string, ReturnType<typeof createStore<HistoryState<AnyRow>>>>()
const historyKey = (address: string, kind: HistoryKind) => `${kind}:${address}`
const EMPTY_HISTORY: HistoryState<AnyRow> = { rows: [], status: 'idle', error: null, at: 0 }

function historyStore(address: string, kind: HistoryKind) {
  const key = historyKey(address, kind)
  let s = histories.get(key)
  if (!s) {
    s = createStore<HistoryState<AnyRow>>(EMPTY_HISTORY)
    histories.set(key, s)
  }
  return s
}

async function loadHistory(address: string, kind: HistoryKind): Promise<void> {
  const s = historyStore(address, kind)
  s.set((v) => ({ ...v, status: v.rows.length ? v.status : 'loading' }))
  try {
    const rows: AnyRow[] = kind === 'fills' ? await liveApi.tradeHistory(address) : kind === 'orders' ? await liveApi.orderHistory(address) : await liveApi.fundingHistory(address)
    s.set({ rows: [...rows].sort((a, b) => b.created_at - a.created_at), status: 'live', error: null, at: Date.now() })
  } catch (e) {
    s.set((v) => ({ ...v, status: v.rows.length ? v.status : 'error', error: e instanceof LiveApiError ? e.message : 'The history could not be read.' }))
  }
}

/** One kind of account history, read when the tab opens and every 30 s while it stays open. */
export function useLiveHistory<T extends AnyRow>(address: string | null, kind: HistoryKind, enabled: boolean): HistoryState<T> {
  const key = enabled && address ? address : null
  const s = key ? historyStore(key, kind) : null
  const state = useSyncExternalStore(
    (listener) => (s ? s.subscribe(listener) : () => undefined),
    () => (s ? s.get() : EMPTY_HISTORY),
    () => EMPTY_HISTORY,
  )
  useEffect(() => {
    if (!key) return
    void loadHistory(key, kind)
    const t = setInterval(() => void loadHistory(key, kind), 30_000)
    return () => clearInterval(t)
  }, [key, kind])
  return state as HistoryState<T>
}
