'use client'

import { useEffect, useMemo } from 'react'

import { useIndexMarkets } from '@/hooks/use-index-markets'
import type { Marks, MarketSpec } from '@/lib/execution/paper'
import { INDEX_BY_PERP } from '@/lib/index-markets/definitions'
import type { IndexMarketSummary } from '@/lib/index-markets/wire'
import { useIndexPaper } from '@/stores/index-paper'

/** Contract terms of an index perpetual in the paper engine's shape. */
export function indexSpec(perpSymbol: string): MarketSpec | undefined {
  const def = INDEX_BY_PERP[perpSymbol]
  if (!def) return undefined
  const p = def.perp
  return { maxLeverage: p.maxLeverage, maintenanceMargin: p.maintenanceMargin, minNotional: p.minNotional, maxOrderNotional: p.maxOrderNotional, maxPositionNotional: p.maxPositionNotional, takerFee: p.takerFee, makerFee: p.makerFee, slippage: 0.0005 }
}

/** Marks for the paper engine from index market summaries: price, hourly funding, contract terms and the halt flag. */
export function indexMarksOf(markets: IndexMarketSummary[]): Marks {
  const marks: Marks = {}
  for (const m of markets) {
    if (m.price === null) continue
    marks[m.perpSymbol] = { mark: m.price, funding: m.funding?.rate ?? 0, spec: indexSpec(m.perpSymbol), halted: m.status === 'halted' || m.status === 'pending' }
  }
  return marks
}

/** Feeds index marks into the index paper account so resting orders, liquidations and funding advance while the OS is open. */
export function useIndexPaperTicker(): Marks {
  const { markets } = useIndexMarkets()
  const onMarks = useIndexPaper((s) => s.onMarks)
  const marks = useMemo(() => indexMarksOf(markets), [markets])
  useEffect(() => {
    if (Object.keys(marks).length === 0) return
    onMarks(marks)
  }, [marks, onMarks])
  return marks
}
