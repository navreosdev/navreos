'use client'

import { useEffect } from 'react'

import { usePerps } from '@/hooks/use-perps'
import type { Marks } from '@/lib/execution/paper'
import { usePaper } from '@/stores/paper'

/** Feeds live marks into the paper engine so resting orders, liquidations and funding advance while any OS page is open. */
export function usePaperTicker() {
  const { markets } = usePerps()
  const onMarks = usePaper((s) => s.onMarks)
  useEffect(() => {
    if (markets.length === 0) return
    const marks: Marks = {}
    for (const m of markets) marks[m.symbol] = { mark: m.mark, funding: m.funding }
    onMarks(marks)
  }, [markets, onMarks])
}

export function marksOf(markets: { symbol: string; mark: number; funding: number }[]): Marks {
  const marks: Marks = {}
  for (const m of markets) marks[m.symbol] = { mark: m.mark, funding: m.funding }
  return marks
}
