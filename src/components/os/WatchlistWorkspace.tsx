'use client'

import { Star, X } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'

import { PageHead } from '@/components/os/PageHead'
import { Change } from '@/components/ui/Change'
import { Empty, Loading } from '@/components/ui/States'
import { SourceTag } from '@/components/ui/Tag'
import { usePerps } from '@/hooks/use-perps'
import { useIndexMarkets } from '@/hooks/use-index-markets'
import { useSnapshot } from '@/hooks/use-snapshot'
import { PriceFlash } from '@/components/index-markets/shared'
import { formatCompact, formatPrice, formatRate } from '@/lib/format'
import { useHydrated } from '@/stores/hydration'
import { useSettings } from '@/stores/settings'

/** The watchlist: the markets you follow, with live marks, funding and the narratives they belong to. */
export function WatchlistWorkspace() {
  const hydrated = useHydrated()
  const watchlist = useSettings((s) => s.watchlist)
  const toggle = useSettings((s) => s.toggleWatch)
  const indexFavorites = useSettings((s) => s.indexFavorites)
  const toggleIndexFavorite = useSettings((s) => s.toggleIndexFavorite)
  const indexMarkets = useIndexMarkets()
  const perps = usePerps()
  const { snapshot } = useSnapshot()
  const [add, setAdd] = useState('')
  const narrativesOf = useMemo(() => {
    const out: Record<string, { id: string; name: string }[]> = {}
    for (const n of snapshot?.narratives ?? []) for (const a of n.assets) if (a.perp) (out[a.perp] ??= []).push({ id: n.id, name: n.name })
    return out
  }, [snapshot])
  const rows = watchlist.map((s) => perps.markets.find((m) => m.symbol === s) ?? null)
  const remaining = perps.markets.filter((m) => !watchlist.includes(m.symbol))
  return (
    <div className="p-3 sm:p-4" data-testid="watchlist">
      <PageHead code="07" title="WATCHLISTS" sub="Markets you follow: venue perpetuals streamed from Pacifica, and the index perpetuals you starred in the explorer. Both lists live in this browser." right={<SourceTag state={perps.state === 'loading' ? 'loading' : perps.state} label={perps.note ?? 'Pacifica'} />} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Add a market" className="min-w-48" data-testid="watch-add-select">
          <option value="">add a market…</option>
          {remaining.map((m) => (
            <option key={m.symbol} value={m.symbol}>
              {m.symbol} · {formatPrice(m.mark)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!add}
          onClick={() => {
            if (add) toggle(add)
            setAdd('')
          }}
          data-testid="watch-add"
        >
          <Star size={12} /> watch
        </button>
        <span className="text-[0.62rem] text-mute">up to 30 markets · also the star in the perp terminal</span>
      </div>
      {!hydrated && <Loading label="READING WATCHLIST" />}
      {hydrated && watchlist.length === 0 && <Empty title="EMPTY WATCHLIST">Add a market above or star one in the perp terminal.</Empty>}
      <IndexFavorites hydrated={hydrated} favorites={indexFavorites} toggle={toggleIndexFavorite} markets={indexMarkets.markets} />
      {hydrated && watchlist.length > 0 && (
        <div className="frame window-in overflow-x-auto">
          <table className="tbl w-full text-[0.7rem]" data-testid="watch-table">
            <thead>
              <tr>
                <th className="text-left">market</th>
                <th className="r">mark</th>
                <th className="r">24h</th>
                <th className="r">funding/h</th>
                <th className="r">open interest</th>
                <th className="r">vol 24h</th>
                <th className="text-left">narratives</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((m, i) => {
                const symbol = watchlist[i] as string
                return (
                  <tr key={symbol}>
                    <td>
                      <Link href={`/perps?m=${symbol}`} className="text-ink hover:text-ph">
                        {symbol}
                      </Link>
                    </td>
                    <td className="r num text-ph">{m ? formatPrice(m.mark) : <span className="text-mute">not listed</span>}</td>
                    <td className="r">{m && <Change value={m.change24h} />}</td>
                    <td className={`r num ${m && m.funding > 0 ? 'text-amber' : 'text-ph2'}`}>{m ? formatRate(m.funding) : ''}</td>
                    <td className="r num">{m ? formatCompact(m.openInterestUsd) : ''}</td>
                    <td className="r num">{m ? formatCompact(m.volume24h) : ''}</td>
                    <td>
                      <span className="flex flex-wrap gap-1">
                        {(narrativesOf[symbol] ?? []).map((n) => (
                          <Link key={n.id} href={`/radar/${n.id}`} className="tag hover:text-ph">
                            {n.name}
                          </Link>
                        ))}
                      </span>
                    </td>
                    <td className="r">
                      <button type="button" onClick={() => toggle(symbol)} className="text-mute hover:text-red" aria-label={`Remove ${symbol}`}>
                        <X size={12} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function IndexFavorites({ hydrated, favorites, toggle, markets }: { hydrated: boolean; favorites: string[]; toggle: (id: string) => void; markets: ReturnType<typeof useIndexMarkets>['markets'] }) {
  const rows = favorites.map((id) => markets.find((m) => m.id === id) ?? null)
  return (
    <section className="mt-4" data-testid="index-favorites">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="label">
          <span className="text-ph">04</span> · starred index perpetuals
        </span>
        <span className="text-[0.62rem] text-mute">star an index in the explorer or on its page</span>
        <Link href="/markets" className="tag ml-auto hover:text-ph">
          index markets
        </Link>
      </div>
      {hydrated && favorites.length === 0 && <Empty title="NO STARRED INDEX">Open the index markets and press the ★ of a row.</Empty>}
      {hydrated && favorites.length > 0 && (
        <div className="frame window-in overflow-x-auto">
          <table className="tbl w-full text-[0.7rem]" data-testid="index-favorites-table">
            <thead>
              <tr>
                <th className="text-left">index perp</th>
                <th className="r">mark</th>
                <th className="r">24h</th>
                <th className="r">funding/h</th>
                <th className="r">strength</th>
                <th className="text-left">state</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((m, i) => {
                const id = favorites[i] as string
                return (
                  <tr key={id}>
                    <td>
                      <Link href={`/markets/${id}`} className="text-ink hover:text-ph">
                        {m ? m.name : id}
                        {m && <span className="ml-1 text-mute">{m.perpSymbol}</span>}
                      </Link>
                    </td>
                    <td className="r">{m ? <PriceFlash value={m.price} className="text-ph" /> : <span className="text-mute">loading</span>}</td>
                    <td className="r">{m && <Change value={m.change24h} />}</td>
                    <td className={`r num ${m && m.funding && m.funding.rate > 0 ? 'text-amber' : 'text-ph2'}`}>{m && m.funding ? formatRate(m.funding.rate) : ''}</td>
                    <td className="r num">{m && m.narrativeScore !== null ? m.narrativeScore.toFixed(0) : ''}</td>
                    <td className={m ? (m.freshness === 'live' ? 'text-ph' : m.freshness === 'halted' ? 'text-red' : 'text-amber') : ''}>{m ? (m.status === 'pending' ? 'pending' : m.freshness) : ''}</td>
                    <td className="r">
                      <button type="button" onClick={() => toggle(id)} className="text-mute hover:text-red" aria-label={`Remove ${id}`}>
                        <X size={12} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
