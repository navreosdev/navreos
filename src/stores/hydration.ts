'use client'

import { useEffect, useSyncExternalStore } from 'react'

import { createStore } from '@/lib/store'

import { useExecution } from './execution'
import { useIndexPaper } from './index-paper'
import { useIndices } from './indices'
import { usePaper } from './paper'
import { useSettings } from './settings'

/**
 * Persisted stores skip hydration during render (the server has no localStorage) and are rehydrated once on
 * the client. `useHydrated` gates the screens that print stored figures until then. The flag heals itself: if
 * this module is re-evaluated (a hot update in development) while the stores already hold their data, the
 * next reader sees them as hydrated at once.
 */
const store = createStore(false)
const STORES = [useSettings, usePaper, useIndexPaper, useIndices, useExecution] as const
let started = false

export function rehydrateStores(): void {
  if (store.get()) return
  if (STORES.every((s) => s.persist.hasHydrated())) {
    store.set(true)
    return
  }
  if (started) return
  started = true
  void Promise.all(STORES.map((s) => s.persist.rehydrate()))
    .catch(() => undefined)
    .then(() => store.set(true))
}

export function useHydrated(): boolean {
  const hydrated = useSyncExternalStore(store.subscribe, store.get, () => false)
  useEffect(() => {
    if (!hydrated) rehydrateStores()
  }, [hydrated])
  return hydrated
}
