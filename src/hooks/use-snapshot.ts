'use client'

import { useCallback, useEffect, useSyncExternalStore } from 'react'

import type { Snapshot } from '@/lib/market-data/snapshot'
import { serializeWeights } from '@/lib/narrative-engine/weights'
import { createStore } from '@/lib/store'
import { syslog } from '@/lib/syslog'
import { useSettings } from '@/stores/settings'

/**
 * One shared snapshot per weight setting, refreshed on an interval while any panel is mounted. Several panels
 * share one request. The weights come from Settings and travel as ?w= so the server scores accordingly.
 */
interface SnapshotState {
  key: string
  data: Snapshot | null
  error: string | null
  loading: boolean
  fetchedAt: number
}

const store = createStore<SnapshotState>({ key: '', data: null, error: null, loading: false, fetchedAt: 0 })
let inflight: Promise<void> | null = null
let mounted = 0
let timer: ReturnType<typeof setInterval> | null = null

async function load(key: string, force = false): Promise<void> {
  const s = store.get()
  if (!force && s.key === key && s.data && Date.now() - s.fetchedAt < 20_000) return
  if (inflight && s.key === key) return inflight
  store.set((p) => ({ ...p, key, loading: true }))
  inflight = fetch(`/api/snapshot?w=${key}`, { cache: 'no-store' })
    .then(async (r) => {
      if (!r.ok) throw new Error((await r.json().catch(() => ({ error: `HTTP ${r.status}` }))).error ?? `HTTP ${r.status}`)
      return (await r.json()) as Snapshot
    })
    .then((data) => {
      store.set({ key, data, error: null, loading: false, fetchedAt: Date.now() })
      syslog('data', `snapshot ${data.sample ? 'SAMPLE' : 'live'} · ${data.narratives.length} narratives scored · top ${data.narratives[0]?.name ?? '—'} ${data.narratives[0]?.score.toFixed(1) ?? ''}`)
    })
    .catch((e: unknown) => {
      const text = e instanceof Error ? e.message : 'snapshot unavailable'
      store.set((p) => ({ ...p, key, error: text, loading: false }))
      syslog('data', `snapshot read failed: ${text}`)
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

const serverState: SnapshotState = { key: '', data: null, error: null, loading: true, fetchedAt: 0 }

export function useSnapshot() {
  const weights = useSettings((s) => s.weights)
  const refreshSec = useSettings((s) => s.refreshSec)
  const key = serializeWeights(weights)
  const state = useSyncExternalStore(store.subscribe, store.get, () => serverState)
  useEffect(() => {
    mounted += 1
    void load(key)
    if (!timer) timer = setInterval(() => void load(store.get().key, true), refreshSec * 1000)
    return () => {
      mounted -= 1
      if (mounted === 0 && timer) {
        clearInterval(timer)
        timer = null
      }
    }
  }, [key, refreshSec])
  const refresh = useCallback(() => load(key, true), [key])
  const matches = state.key === key
  return { snapshot: matches ? state.data : state.data, stale: !matches, error: state.error, loading: state.loading && !state.data, refresh, fetchedAt: state.fetchedAt }
}
