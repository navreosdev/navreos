'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type { IndexDefinition } from '@/lib/index-engine'

/** Custom indices live in the visitor's browser (localStorage). Nothing is uploaded. */
interface IndicesState {
  indices: IndexDefinition[]
  save: (def: IndexDefinition) => void
  remove: (id: string) => void
}

export const useIndices = create<IndicesState>()(
  persist(
    (set) => ({
      indices: [],
      save: (def) => set((s) => ({ indices: [def, ...s.indices.filter((i) => i.id !== def.id)].slice(0, 40) })),
      remove: (id) => set((s) => ({ indices: s.indices.filter((i) => i.id !== id) })),
    }),
    { name: 'navreos:indices:v1', skipHydration: true },
  ),
)
