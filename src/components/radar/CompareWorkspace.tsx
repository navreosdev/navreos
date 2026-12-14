'use client'

import clsx from 'clsx'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'

import { LineChart, type LineSpec } from '@/components/charts/LineChart'
import { SERIES_COLORS } from '@/components/charts/theme'
import { PageHead } from '@/components/os/PageHead'
import { SnapshotStatus } from '@/components/os/SnapshotStatus'
import { Change } from '@/components/ui/Change'
import { Meter } from '@/components/ui/Meter'
import { Empty, ErrorBox, Loading } from '@/components/ui/States'
import { ClassTag } from '@/components/ui/Tag'
import { useSnapshot } from '@/hooks/use-snapshot'
import { formatCompact } from '@/lib/format'
import type { Snapshot } from '@/lib/market-data/snapshot'
import { COMPONENT_KEYS, COMPONENT_LABELS, type NarrativeScore } from '@/lib/narrative-engine/types'

/* Pure helpers. This screen re-renders only on a snapshot refresh or an ids change, both of which should redraw the chart. */
function pickNarratives(idsKey: string, snapshot: Snapshot | null): NarrativeScore[] {
  const list = snapshot?.narratives ?? []
  return (idsKey ? idsKey.split(',') : []).map((id) => list.find((n) => n.id === id)).filter((n): n is NarrativeScore => n !== undefined)
}

function overlaySeries(chosen: NarrativeScore[], snapshot: Snapshot | null): LineSpec[] {
  if (!snapshot) return []
  const end = Math.floor(snapshot.dataAsOf / 1000)
  return chosen.map((n, i) => ({ id: n.id, color: SERIES_COLORS[i % SERIES_COLORS.length] as string, points: n.index7d.map((v, k) => ({ time: end - (n.index7d.length - 1 - k) * 3600, value: v })), width: 2 as const }))
}

/** Two to four narratives side by side: scores, components, horizons, structure, and their 7-day indices overlaid. */
export function CompareWorkspace() {
  const params = useSearchParams()
  const router = useRouter()
  const { snapshot, error, loading } = useSnapshot()
  const idsKey = (params.get('ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 4).join(',')
  const ids = idsKey ? idsKey.split(',') : []
  const all = snapshot?.narratives ?? []
  const chosen = pickNarratives(idsKey, snapshot)
  const setIds = (next: string[]) => router.replace(`/radar/compare${next.length ? `?ids=${next.join(',')}` : ''}`)
  const toggle = (id: string) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-4))
  const overlay = overlaySeries(chosen, snapshot)

  const corr = (a: string, b: string): number | null => {
    if (!snapshot) return null
    const i = snapshot.correlation.ids.indexOf(a)
    const j = snapshot.correlation.ids.indexOf(b)
    return i >= 0 && j >= 0 ? (snapshot.correlation.matrix[i]?.[j] ?? null) : null
  }

  return (
    <div className="p-3 sm:p-4" data-testid="compare">
      <PageHead code="01.CMP" title="COMPARE NARRATIVES" sub="Pick two to four narratives. Every figure comes from the same snapshot, so the columns are comparable." right={<SnapshotStatus />} />
      {error && !snapshot && <ErrorBox title="SNAPSHOT UNAVAILABLE">{error}</ErrorBox>}
      {loading && !snapshot && <Loading label="LOADING" />}
      {snapshot && (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {all.map((n) => (
              <button key={n.id} type="button" onClick={() => toggle(n.id)} className={clsx('tag', ids.includes(n.id) && 'tag-ph')} aria-pressed={ids.includes(n.id)} data-testid={`pick-${n.id}`}>
                {n.name}
              </button>
            ))}
          </div>
          {chosen.length < 2 ? (
            <Empty title="PICK AT LEAST TWO">Tap the narratives above, or tick rows on the radar list.</Empty>
          ) : (
            <div className="space-y-3">
              <div className="frame window-in overflow-x-auto">
                <table className="tbl w-full text-[0.7rem]" data-testid="compare-table">
                  <thead>
                    <tr>
                      <th className="w-40 text-left">metric</th>
                      {chosen.map((n, i) => (
                        <th key={n.id} className="text-left">
                          <Link href={`/radar/${n.id}`} className="hover:text-ph" style={{ color: SERIES_COLORS[i % SERIES_COLORS.length] }}>
                            {n.name}
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="text-mute">score</td>
                      {chosen.map((n) => (
                        <td key={n.id}>
                          <span className="num text-lg text-ph">{n.score.toFixed(1)}</span> <ClassTag value={n.classification} />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="text-mute">Δ score 24h</td>
                      {chosen.map((n) => (
                        <td key={n.id} className="num">
                          {n.delta === null ? '—' : <span className={n.delta >= 0 ? 'up' : 'down'}>{n.delta >= 0 ? '+' : ''}{n.delta.toFixed(1)}</span>}
                        </td>
                      ))}
                    </tr>
                    {COMPONENT_KEYS.map((k) => (
                      <tr key={k}>
                        <td className="text-mute">{COMPONENT_LABELS[k]}</td>
                        {chosen.map((n) => {
                          const c = n.components.find((x) => x.key === k)
                          return (
                            <td key={n.id}>
                              <span className="flex items-center gap-2">
                                <Meter value={c?.value ?? null} className="w-16" />
                                <span className="num">{c?.value === null || c?.value === undefined ? 'n/a' : c.value.toFixed(0)}</span>
                                <span className="text-[0.6rem] text-mute">{c ? `${c.applied.toFixed(0)}%` : ''}</span>
                              </span>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                    {(
                      [
                        ['1h', (n: NarrativeScore) => <Change value={n.change1h} />],
                        ['24h', (n: NarrativeScore) => <Change value={n.change24h} />],
                        ['7d', (n: NarrativeScore) => <Change value={n.change7d} />],
                        ['30d', (n: NarrativeScore) => <Change value={n.change30d} />],
                        ['market cap', (n: NarrativeScore) => <span className="num">{formatCompact(n.marketCap)}</span>],
                        ['24h volume', (n: NarrativeScore) => <span className="num">{formatCompact(n.volume24h)}</span>],
                        ['turnover', (n: NarrativeScore) => <span className="num">{(n.turnover * 100).toFixed(1)}%</span>],
                        ['volatility 7d', (n: NarrativeScore) => <span className="num">{n.volatility7d === null ? '—' : `${n.volatility7d.toFixed(0)}%`}</span>],
                        ['cohesion', (n: NarrativeScore) => <span className="num">{n.cohesion === null ? '—' : n.cohesion.toFixed(2)}</span>],
                        ['dominance', (n: NarrativeScore) => <span className="num">{(n.dominance * 100).toFixed(0)}% {n.assets[0]?.symbol}</span>],
                        ['assets · perps', (n: NarrativeScore) => <span className="num">{n.assetCount} · {n.perpCount}</span>],
                        ['perp open interest', (n: NarrativeScore) => <span className="num">{formatCompact(n.perpOpenInterestUsd)}</span>],
                        ['trending', (n: NarrativeScore) => <span>{n.trendingHits.length ? n.trendingHits.join(', ') : '—'}</span>],
                      ] as const
                    ).map(([label, render]) => (
                      <tr key={label}>
                        <td className="text-mute">{label}</td>
                        {chosen.map((n) => (
                          <td key={n.id}>{render(n)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
                <div className="frame window-in">
                  <div className="frame-head">
                    <b>IDX</b>
                    <span>7-day hourly indices · base 100</span>
                  </div>
                  <div className="p-2">
                    <LineChart series={overlay} height={260} timeVisible baseline={100} />
                  </div>
                </div>
                <div className="frame window-in">
                  <div className="frame-head">
                    <b>COR</b>
                    <span>pairwise correlation</span>
                  </div>
                  <ul className="p-3 text-[0.7rem]">
                    {chosen.flatMap((a, i) =>
                      chosen.slice(i + 1).map((b) => {
                        const v = corr(a.id, b.id)
                        return (
                          <li key={`${a.id}-${b.id}`} className="flex items-center justify-between border-b border-line/60 py-1">
                            <span className="text-dim">
                              {a.name} ↔ {b.name}
                            </span>
                            <span className={`num ${v === null ? 'text-mute' : v >= 0.55 ? 'text-ph' : v < 0 ? 'text-red' : 'text-ink'}`}>{v === null ? 'n/a' : v.toFixed(2)}</span>
                          </li>
                        )
                      }),
                    )}
                  </ul>
                  <div className="px-3 pb-3 text-[0.62rem] text-mute">Pearson correlation of hourly log returns over the last 7 days. Above 0.55 the radar joins the pair.</div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
