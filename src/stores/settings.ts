'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { DEFAULT_WEIGHTS, type ComponentKey, type Weights } from '@/lib/narrative-engine/types'

interface SettingsState {
  weights: Weights
  setWeight: (key: ComponentKey, value: number) => void
  resetWeights: () => void
  crt: boolean
  setCrt: (on: boolean) => void
  refreshSec: number
  setRefreshSec: (s: number) => void
  watchlist: string[]
  toggleWatch: (symbol: string) => void
  /** Index markets starred in the explorer, by market id. */
  indexFavorites: string[]
  toggleIndexFavorite: (id: string) => void
  bootSeen: boolean
  setBootSeen: (v: boolean) => void
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      weights: { ...DEFAULT_WEIGHTS },
      setWeight: (key, value) => set((s) => ({ weights: { ...s.weights, [key]: Math.max(0, Math.min(100, Math.round(value))) } })),
      resetWeights: () => set({ weights: { ...DEFAULT_WEIGHTS } }),
      crt: true,
      setCrt: (crt) => set({ crt }),
      refreshSec: 60,
      setRefreshSec: (refreshSec) => set({ refreshSec: Math.max(15, Math.min(600, refreshSec)) }),
      watchlist: ['SOL', 'BTC', 'ETH', 'HYPE'],
      toggleWatch: (symbol) => set((s) => ({ watchlist: s.watchlist.includes(symbol) ? s.watchlist.filter((x) => x !== symbol) : [...s.watchlist, symbol].slice(0, 30) })),
      indexFavorites: [],
      toggleIndexFavorite: (id) => set((s) => ({ indexFavorites: s.indexFavorites.includes(id) ? s.indexFavorites.filter((x) => x !== id) : [...s.indexFavorites, id].slice(0, 40) })),
      bootSeen: false,
      setBootSeen: (bootSeen) => set({ bootSeen }),
    }),
    { name: 'navreos:settings:v1', skipHydration: true, partialize: (s) => ({ weights: s.weights, crt: s.crt, refreshSec: s.refreshSec, watchlist: s.watchlist, indexFavorites: s.indexFavorites }) },
  ),
)
