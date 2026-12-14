'use client'

import { useEffect, useSyncExternalStore } from 'react'

import type { SolanaStatus } from '@/lib/market-data/types'
import { createStore } from '@/lib/store'

interface State {
  status: (SolanaStatus & { stale: boolean }) | null
  error: string | null
}

const store = createStore<State>({ status: null, error: null })
let mounted = 0
let timer: ReturnType<typeof setInterval> | null = null

async function load() {
  try {
    const r = await fetch('/api/solana', { cache: 'no-store' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    store.set({ status: (await r.json()) as State['status'], error: null })
  } catch (e) {
    store.set((s) => ({ ...s, error: e instanceof Error ? e.message : 'rpc unavailable' }))
  }
}

const serverState: State = { status: null, error: null }

export function useSolanaStatus() {
  const state = useSyncExternalStore(store.subscribe, store.get, () => serverState)
  useEffect(() => {
    mounted += 1
    if (mounted === 1) {
      void load()
      timer = setInterval(() => void load(), 12_000)
    }
    return () => {
      mounted -= 1
      if (mounted === 0 && timer) {
        clearInterval(timer)
        timer = null
      }
    }
  }, [])
  return state
}
