'use client'

import clsx from 'clsx'
import { Star } from 'lucide-react'
import { useState } from 'react'

import { Change } from '@/components/ui/Change'
import { formatPrice } from '@/lib/format'
import type { PerpMarket } from '@/lib/market-data/types'

interface Props {
  markets: PerpMarket[]
  selected: string | null
  onSelect: (symbol: string) => void
  watchlist: string[]
  onToggleWatch: (symbol: string) => void
  /** Narrative names per venue symbol. */
  categories: Record<string, string[]>
  categoryNames: string[]
  className?: string
}

/** The market selector: search, narrative categories, watchlist, and the list with live marks. */
export function MarketList({ markets, selected, onSelect, watchlist, onToggleWatch, categories, categoryNames, className }: Props) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string>('ALL')
  const q = search.trim().toUpperCase()
  const rows = markets.filter((m) => {
    if (q && !m.symbol.toUpperCase().includes(q) && !m.base.toUpperCase().includes(q)) return false
    if (category === 'WATCHLIST') return watchlist.includes(m.symbol)
    if (category !== 'ALL') return (categories[m.symbol] ?? []).includes(category)
    return true
  })
  return (
    <div className={clsx('frame flex min-h-0 flex-col', className)} data-testid="market-list">
      <div className="frame-head">
        <b>MKT</b>
        <span>markets · {markets.length}</span>
      </div>
      <div className="space-y-2 p-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="search" aria-label="Search markets" className="w-full" data-testid="market-search" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" className="w-full" data-testid="market-category">
          <option value="ALL">ALL MARKETS</option>
          <option value="WATCHLIST">WATCHLIST ({watchlist.length})</option>
          {categoryNames.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto text-[0.68rem]" role="listbox" aria-label="Markets">
        {rows.length === 0 && <li className="p-3 text-mute">No market matches.</li>}
        {rows.map((m) => (
          <li key={m.symbol} role="option" aria-selected={m.symbol === selected} className={clsx('flex items-center gap-1 border-b border-line/50', m.symbol === selected && 'bg-ph/10')}>
            <button type="button" onClick={() => onSelect(m.symbol)} className="grid flex-1 grid-cols-[1fr_auto_auto] items-center gap-2 px-2 py-1.5 text-left hover:bg-ph/5" data-testid={`market-${m.symbol}`}>
              <span className="truncate text-ink">{m.symbol}</span>
              <span className="num text-ph">{formatPrice(m.mark)}</span>
              <Change value={m.change24h} className="w-14 text-right text-[0.62rem]" />
            </button>
            <button type="button" onClick={() => onToggleWatch(m.symbol)} className={clsx('px-2 py-1.5', watchlist.includes(m.symbol) ? 'text-amber' : 'text-line2 hover:text-mute')} aria-label={`${watchlist.includes(m.symbol) ? 'Remove from' : 'Add to'} watchlist: ${m.symbol}`} aria-pressed={watchlist.includes(m.symbol)}>
              <Star size={11} fill={watchlist.includes(m.symbol) ? 'currentColor' : 'none'} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
