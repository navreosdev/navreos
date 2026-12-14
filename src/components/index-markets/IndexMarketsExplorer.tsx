'use client'

import clsx from 'clsx'
import { ArrowDown, ArrowUp, Search, Star } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { PageHead } from '@/components/os/PageHead'
import { Change } from '@/components/ui/Change'
import { Meter } from '@/components/ui/Meter'
import { Sparkline } from '@/components/ui/Sparkline'
import { ErrorBox, Loading } from '@/components/ui/States'
import { Tag } from '@/components/ui/Tag'
import { useNow } from '@/hooks/use-clock'
import { useIndexMarkets } from '@/hooks/use-index-markets'
import { formatAge, formatCompact, formatRate } from '@/lib/format'
import { CATEGORY_LABELS } from '@/lib/index-markets/definitions'
import { CATEGORIES, type Category } from '@/lib/index-markets/types'
import type { IndexMarketSummary } from '@/lib/index-markets/wire'
import { useHydrated } from '@/stores/hydration'
import { useSettings } from '@/stores/settings'

import { EngineLine, FreshnessTag, ModeBanner, philosophy, PriceFlash, tagline } from './shared'

type SortKey = 'name' | 'price' | 'change24h' | 'constituentVolume24h' | 'assetCount' | 'narrativeScore' | 'funding' | 'venueOpenInterestUsd'
type Filter = 'ALL' | 'FAV' | Category

const COLUMNS: { key: SortKey; label: string; align?: 'r'; title: string }[] = [
  { key: 'name', label: 'market', title: 'Index name and perpetual symbol' },
  { key: 'price', label: 'index', align: 'r', title: 'Index value: the perpetual mark. Base 1,000 at inception.' },
  { key: 'change24h', label: '24h', align: 'r', title: '24-hour change of the index value' },
  { key: 'constituentVolume24h', label: 'basket vol 24h', align: 'r', title: 'Basket-weighted 24h traded volume of the constituents (USD): the underlying market, not this perpetual' },
  { key: 'assetCount', label: 'assets', align: 'r', title: 'Eligible constituents / constituents in the methodology' },
  { key: 'narrativeScore', label: 'narrative strength', title: 'Narrative Strength Score of the narrative behind the index (0–100)' },
  { key: 'funding', label: 'funding/h', align: 'r', title: 'Hourly funding: basket-weighted venue funding of covered constituents; coverage below' },
  { key: 'venueOpenInterestUsd', label: 'venue OI', align: 'r', title: 'Weighted open interest of the constituents with a venue perpetual, and the share of weight covered' },
]

const sortValue = (m: IndexMarketSummary, key: SortKey): number | string | null => {
  switch (key) {
    case 'name':
      return m.name
    case 'funding':
      return m.funding?.rate ?? null
    case 'assetCount':
      return m.eligibleCount
    default:
      return m[key]
  }
}

/** The explorer: every index market as a row of the terminal, searchable, filtered by category, sortable, starred. */
export function IndexMarketsExplorer() {
  const router = useRouter()
  const { markets, engine, error, loading, fetchedAt } = useIndexMarkets()
  const hydrated = useHydrated()
  const favorites = useSettings((s) => s.indexFavorites)
  const toggleFavorite = useSettings((s) => s.toggleIndexFavorite)
  const now = useNow()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'narrativeScore', dir: 'desc' })

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = markets.filter((m) => {
      if (filter === 'FAV' && !favorites.includes(m.id)) return false
      if (filter !== 'ALL' && filter !== 'FAV' && m.category !== filter) return false
      if (!q) return true
      return `${m.name} ${m.symbol} ${m.perpSymbol} ${m.id} ${CATEGORY_LABELS[m.category]} ${m.classification ?? ''}`.toLowerCase().includes(q)
    })
    const dir = sort.dir === 'asc' ? 1 : -1
    out.sort((a, b) => {
      const x = sortValue(a, sort.key)
      const y = sortValue(b, sort.key)
      if (x === null && y === null) return 0
      if (x === null) return 1
      if (y === null) return -1
      if (typeof x === 'string' || typeof y === 'string') return String(x).localeCompare(String(y)) * dir
      return (x - y) * dir
    })
    return out
  }, [markets, query, filter, favorites, sort])

  const setSortKey = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }))
  const active = markets.filter((m) => m.status === 'active').length

  return (
    <div className="p-3 sm:p-4" data-testid="index-markets">
      <PageHead
        code="04"
        title="INDEX MARKETS"
        sub={
          <>
            <span className="text-ink">{tagline}</span> Each narrative of the radar is a published basket of public assets; each basket is the reference of one perpetual market. {philosophy.charAt(0) + philosophy.slice(1).toLowerCase()}
          </>
        }
        right={
          <>
            {engine && <FreshnessTag freshness={engine.mode === 'sample' ? 'sample' : 'live'} title={engine.label} />}
            <Link href="/methodology" className="tag hover:text-ph" data-testid="link-methodology">
              methodology
            </Link>
            <Link href="/perps" className="tag hover:text-ph">
              single-asset perps
            </Link>
          </>
        }
      />
      <ModeBanner engine={engine} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 border border-line bg-bg px-2 py-1 text-[0.68rem] text-dim focus-within:border-ph2">
          <Search size={12} className="text-mute" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="search index, symbol, category" aria-label="Search index markets" className="w-56 border-0 bg-transparent p-0 text-ink outline-none" data-testid="index-search" />
        </label>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Category filter">
          {(['ALL', 'FAV', ...CATEGORIES] as Filter[]).map((c) => (
            <button key={c} type="button" role="tab" aria-selected={filter === c} onClick={() => setFilter(c)} className={clsx('tag', filter === c && 'tag-ph')} data-testid={`index-filter-${c}`}>
              {c === 'FAV' ? <Star size={10} className="inline" /> : null} {c === 'ALL' ? 'all' : c === 'FAV' ? `starred${hydrated && favorites.length ? ` ${favorites.length}` : ''}` : CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
        <span className="ml-auto text-[0.62rem] text-mute" suppressHydrationWarning>
          {markets.length} index perpetuals · {active} active{fetchedAt > 0 && now > 0 ? ` · refreshed ${formatAge(fetchedAt, now)} ago` : ''}
        </span>
      </div>
      {error && markets.length === 0 && <ErrorBox title="INDEX ENGINE UNREACHABLE">{error}</ErrorBox>}
      {loading && markets.length === 0 && !error && <Loading label="VALUING BASKETS" />}
      {markets.length > 0 && (
        <div className="frame window-in overflow-x-auto">
          <table className="tbl w-full text-[0.7rem]" data-testid="index-table">
            <thead>
              <tr>
                <th className="w-6" aria-label="Starred" />
                {COLUMNS.map((c) => (
                  <th key={c.key} className={clsx(c.align === 'r' ? 'r' : 'text-left')} title={c.title} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => setSortKey(c.key)} className={clsx('inline-flex items-center gap-1 uppercase hover:text-ph', sort.key === c.key && 'text-ph')} data-testid={`index-sort-${c.key}`}>
                      {c.label}
                      {sort.key === c.key && (sort.dir === 'asc' ? <ArrowUp size={10} /> : <ArrowDown size={10} />)}
                    </button>
                  </th>
                ))}
                <th className="text-left">status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} onClick={() => router.push(`/markets/${m.id}`)} className="cursor-pointer" data-testid="index-row" data-market={m.id}>
                  <td>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleFavorite(m.id)
                      }}
                      className={clsx('hover:text-ph', hydrated && favorites.includes(m.id) ? 'text-amber' : 'text-mute')}
                      aria-label={`${hydrated && favorites.includes(m.id) ? 'Unstar' : 'Star'} ${m.name}`}
                      aria-pressed={hydrated && favorites.includes(m.id)}
                      data-testid={`index-star-${m.id}`}
                    >
                      <Star size={11} fill={hydrated && favorites.includes(m.id) ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                  <td>
                    <Link href={`/markets/${m.id}`} className="block text-ink hover:text-ph" onClick={(e) => e.stopPropagation()}>
                      <span className="font-semibold">{m.name}</span>
                      <span className="ml-2 num text-[0.62rem] text-mute">{m.perpSymbol}</span>
                    </Link>
                    <span className="text-[0.6rem] text-mute">
                      {CATEGORY_LABELS[m.category]} · {m.weighting} · {m.schedule.schedule}
                      {m.schedule.thresholdPct !== null ? ` / ${m.schedule.thresholdPct}pp` : ''} · {m.maxLeverage}x
                    </span>
                  </td>
                  <td className="r">
                    <PriceFlash value={m.price} className="text-sm text-ph" />
                    <div className="hidden xl:block">
                      <Sparkline values={m.spark} width={72} height={16} className="ml-auto" />
                    </div>
                  </td>
                  <td className="r">
                    <Change value={m.change24h} />
                  </td>
                  <td className="r num">{formatCompact(m.constituentVolume24h)}</td>
                  <td className="r num">
                    {m.eligibleCount}/{m.assetCount}
                  </td>
                  <td className="min-w-28">
                    {m.narrativeScore !== null ? (
                      <span className="flex items-center gap-2">
                        <Meter value={m.narrativeScore} className="w-16" label={`${m.name} narrative strength`} />
                        <span className="num text-ink">{m.narrativeScore.toFixed(0)}</span>
                        <span className="hidden text-[0.6rem] text-mute lg:inline">{m.classification}</span>
                      </span>
                    ) : (
                      <span className="text-mute">—</span>
                    )}
                  </td>
                  <td className={clsx('r num', m.funding && m.funding.rate > 0 ? 'text-amber' : 'text-ph2')}>
                    {m.funding ? formatRate(m.funding.rate) : <span className="text-mute">—</span>}
                    {m.funding && <div className="text-[0.58rem] text-mute">{Math.round(m.funding.coverage * 100)}% covered</div>}
                  </td>
                  <td className="r num">
                    {m.venueOpenInterestUsd !== null ? formatCompact(m.venueOpenInterestUsd) : <span className="text-mute">—</span>}
                    {m.venueOpenInterestUsd !== null && <div className="text-[0.58rem] text-mute">{Math.round(m.venueCoverage * 100)}% of weight</div>}
                  </td>
                  <td>
                    <FreshnessTag freshness={m.freshness} status={m.status} title={m.notes.join(' · ') || undefined} />
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={COLUMNS.length + 2} className="p-6 text-center text-mute">
                    {filter === 'FAV' ? 'No starred index yet: star one with the ★ of its row.' : 'No index matches the search.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3 space-y-1">
        <EngineLine engine={engine} now={now} />
        <div className="flex flex-wrap items-center gap-2 text-[0.6rem] text-mute">
          <Tag tone="amber">PAPER</Tag>
          Index perpetuals execute on the paper adapter: fills at the index mark, virtual balance in this browser. No Solana venue lists basket perpetuals yet; the venue adapter is declared and marked unavailable. Single constituents trade on Pacifica from the perp terminal.
        </div>
      </div>
    </div>
  )
}
