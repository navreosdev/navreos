'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type { ExecutionMode } from '@/lib/execution/adapter'

interface ExecutionState {
  /** The adapter the visitor chose in the ticket. Paper until they switch, and paper again when live is not offered. */
  mode: ExecutionMode
  setMode: (mode: ExecutionMode) => void
  /** Market-order slippage limit for live orders, percent. */
  slippagePct: number
  setSlippagePct: (pct: number) => void
}

export const useExecution = create<ExecutionState>()(
  persist(
    (set) => ({
      mode: 'paper',
      setMode: (mode) => set({ mode }),
      slippagePct: 0.5,
      setSlippagePct: (pct) => set({ slippagePct: Math.max(0.01, Math.min(10, Math.round(pct * 100) / 100)) }),
    }),
    { name: 'navreos:execution:v1', skipHydration: true },
  ),
)
