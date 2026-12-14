'use client'

import clsx from 'clsx'
import { Play, Save, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'

import { LineChart, type LineSpec } from '@/components/charts/LineChart'
import { CHART } from '@/components/charts/theme'
import { PageHead } from '@/components/os/PageHead'
import { SnapshotStatus } from '@/components/os/SnapshotStatus'
import { Change } from '@/components/ui/Change'
import { Meter } from '@/components/ui/Meter'
import { Empty, ErrorBox, Loading, Stat } from '@/components/ui/States'
import { SourceTag, Tag } from '@/components/ui/Tag'
import { useSnapshot } from '@/hooks/use-snapshot'
import { nowMs } from '@/lib/clock'
import { formatCompact, formatDate, formatPct, formatStamp } from '@/lib/format'
import { computeIndexSeries, MAX_CONSTITUENTS, MIN_CONSTITUENTS, newIndexId, targetWeights, valueSinceSaved, type Constituent, type IndexDefinition, type IndexSeries, type Rebalance, type Weighting } from '@/lib/index-engine'
import type { DailyPoint } from '@/lib/market-data/defillama'
import { useHydrated } from '@/stores/hydration'
import { useIndices } from '@/stores/indices'

interface UniverseAsset {
  id: string
  symbol: string
  name: string
  price: number
  marketCap: number
  narratives: string[]
}

interface Backtest {
  def: IndexDefinition
  series: IndexSeries
  at: number
  state: 'live' | 'stale' | 'sample'
  note: string | null
}

const DAYS = [30, 90, 180, 365] as const

/** The Index Forge: construction. Build a thematic basket, weight it, set its rebalancing, backtest it on daily closes, save it. */
export function ForgeWorkspace() {
  const { snapshot, error, loading } = useSnapshot()
  const hydrated = useHydrated()
  const indices = useIndices((s) => s.indices)
  const save = useIndices((s) => s.save)
  const remove = useIndices((s) => s.remove)

  const [name, setName] = useState('')
  const [narrativeId, setNarrativeId] = useState<string>('')
  const [picked, setPicked] = useState<Constituent[]>([])
  const [weighting, setWeighting] = useState<Weighting>('cap')
  const [rebalance, setRebalance] = useState<Rebalance>('monthly')
  const [driftPct, setDriftPct] = useState(10)
  const [days, setDays] = useState<(typeof DAYS)[number]>(90)
  const [search, setSearch] = useState('')
  const [test, setTest] = useState<Backtest | null>(null)
  const [testing, setTesting] = useState(false)
  const [testError, setTestError] = useState<string | null>(null)
  const [savedNote, setSavedNote] = useState<string | null>(null)

  const universe = useMemo<UniverseAsset[]>(() => {
    const map = new Map<string, UniverseAsset>()
    for (const n of snapshot?.narratives ?? []) {
      for (const a of n.assets) {
        const cur = map.get(a.id)
        if (cur) cur.narratives.push(n.name)
        else map.set(a.id, { id: a.id, symbol: a.symbol, name: a.name, price: a.price, marketCap: a.marketCap, narratives: [n.name] })
      }
    }
    return [...map.values()].sort((a, b) => b.marketCap - a.marketCap)
  }, [snapshot])
  const prices = useMemo(() => Object.fromEntries(universe.map((a) => [a.id, a.price])), [universe])

  const chooseNarrative = (id: string) => {
    setNarrativeId(id)
    const n = snapshot?.narratives.find((x) => x.id === id)
    if (!n) return
    setPicked(n.assets.slice(0, MAX_CONSTITUENTS).map((a) => ({ id: a.id, symbol: a.symbol, name: a.name, weight: a.weight, marketCap: a.marketCap })))
    if (!name) setName(`${n.name} INDEX`)
    setTest(null)
  }
  const toggleAsset = (a: UniverseAsset) => {
    setPicked((p) => (p.some((c) => c.id === a.id) ? p.filter((c) => c.id !== a.id) : p.length >= MAX_CONSTITUENTS ? p : [...p, { id: a.id, symbol: a.symbol, name: a.name, weight: 1 / (p.length + 1), marketCap: a.marketCap }]))
    setTest(null)
  }
  const setCustomWeight = (id: string, w: number) => setPicked((p) => p.map((c) => (c.id === id ? { ...c, weight: w } : c)))

  const targets = targetWeights(picked, weighting)
  const definition = (now: number, id: string): IndexDefinition => {
    const n = snapshot?.narratives.find((x) => x.id === narrativeId)
    return { id: test?.def.id ?? id, name: name.trim() || 'UNTITLED INDEX', narrativeId: n?.id ?? null, narrativeName: n?.name ?? null, constituents: targets, weighting, rebalance, driftPct, baseValue: 100, days, createdAt: test?.def.createdAt ?? now, updatedAt: now, basePrices: Object.fromEntries(targets.map((c) => [c.id, prices[c.id] ?? 0])) }
  }

  const runBacktest = () => {
    if (picked.length < MIN_CONSTITUENTS) return
    const def = definition(nowMs(), newIndexId())
    setTesting(true)
    setTestError(null)
    fetch(`/api/history?ids=${def.constituents.map((c) => c.id).join(',')}&days=${days}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = (await r.json()) as { series?: Record<string, DailyPoint[]>; at?: number; state?: Backtest['state']; note?: string | null; error?: string }
        if (!r.ok || !j.series) throw new Error(j.error ?? `HTTP ${r.status}`)
        setTest({ def, series: computeIndexSeries(def, j.series), at: j.at ?? Date.now(), state: j.state ?? 'live', note: j.note ?? null })
      })
      .catch((e: unknown) => setTestError(e instanceof Error ? e.message : 'history unavailable'))
      .finally(() => setTesting(false))
  }
  const saveIndex = () => {
    const def = definition(nowMs(), newIndexId())
    save(def)
    setSavedNote(`${def.name} saved in this browser`)
  }
  const loadSaved = (def: IndexDefinition) => {
    setName(def.name)
    setNarrativeId(def.narrativeId ?? '')
    setPicked(def.constituents)
    setWeighting(def.weighting)
    setRebalance(def.rebalance)
    setDriftPct(def.driftPct)
    setDays((DAYS.includes(def.days as (typeof DAYS)[number]) ? def.days : 90) as (typeof DAYS)[number])
    setTest(null)
    setSavedNote(null)
  }

  const chart = useMemo<LineSpec[]>(() => (test && test.series.points.length ? [{ id: 'index', color: CHART.ph, area: true, points: test.series.points.map((p) => ({ time: p.t, value: p.value })) }] : []), [test])
  const markers = useMemo(() => (test ? test.series.rebalances.map((r) => ({ time: r.t, text: 'R' })) : []), [test])
  const filtered = universe.filter((a) => !search || a.symbol.toLowerCase().includes(search.toLowerCase()) || a.name.toLowerCase().includes(search.toLowerCase())).slice(0, 40)

  return (
    <div className="p-3 sm:p-4" data-testid="forge">
      <PageHead code="03" title="INDEX FORGE" sub="Construction. A narrative becomes a basket: constituents, weights, a rebalancing rule, then a backtest on daily closes. An index here is an analytical construct, not an instrument anyone can trade." right={<SnapshotStatus />} />
      {error && !snapshot && <ErrorBox title="UNIVERSE UNAVAILABLE">{error}</ErrorBox>}
      {loading && !snapshot && <Loading label="LOADING UNIVERSE" />}
      {snapshot && (
        <div className="grid gap-3 xl:grid-cols-[16rem_minmax(0,1fr)]">
          <aside className="frame window-in self-start">
            <div className="frame-head">
              <b>LIB</b>
              <span>saved indices · {hydrated ? indices.length : '…'}</span>
            </div>
            <div className="p-2">
              {!hydrated && <div className="label cursor">reading</div>}
              {hydrated && indices.length === 0 && <div className="p-2 text-[0.68rem] text-mute">Nothing saved yet. Build one on the right; it stays in this browser.</div>}
              <ul className="space-y-1">
                {indices.map((d) => {
                  const live = valueSinceSaved(d, prices)
                  return (
                    <li key={d.id} className="border border-line p-2 text-[0.68rem]">
                      <button type="button" onClick={() => loadSaved(d)} className="block w-full text-left text-ink hover:text-ph">
                        {d.name}
                      </button>
                      <div className="mt-1 flex items-center justify-between text-mute">
                        <span>
                          {d.constituents.length} assets · {d.weighting} · {d.rebalance}
                        </span>
                        <button type="button" onClick={() => remove(d.id)} className="text-mute hover:text-red" aria-label={`Delete ${d.name}`}>
                          <Trash2 size={11} />
                        </button>
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="text-mute">since {formatDate(d.createdAt)}</span>
                        {live !== null ? <Change value={live - d.baseValue} /> : <span className="text-mute">—</span>}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          </aside>

          <div className="space-y-3">
            <div className="grid gap-3 lg:grid-cols-2">
              <section className="frame window-in">
                <div className="frame-head">
                  <b>01</b>
                  <span>select narrative</span>
                </div>
                <div className="space-y-2 p-3">
                  <label className="block text-[0.68rem] text-dim">
                    index name
                    <input value={name} onChange={(e) => setName(e.target.value.toUpperCase().slice(0, 40))} placeholder="AI AGENTS INDEX" className="mt-1 w-full" data-testid="forge-name" />
                  </label>
                  <label className="block text-[0.68rem] text-dim">
                    start from a narrative
                    <select value={narrativeId} onChange={(e) => chooseNarrative(e.target.value)} className="mt-1 w-full" data-testid="forge-narrative">
                      <option value="">— custom basket —</option>
                      {snapshot.narratives.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name} · {n.score.toFixed(0)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </section>
              <section className="frame window-in">
                <div className="frame-head">
                  <b>02</b>
                  <span>
                    add assets · {picked.length}/{MAX_CONSTITUENTS}
                  </span>
                </div>
                <div className="p-3">
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="search the 104-asset universe" className="w-full" aria-label="Search assets" data-testid="forge-search" />
                  <div className="mt-2 flex max-h-32 flex-wrap gap-1 overflow-auto">
                    {filtered.map((a) => {
                      const on = picked.some((c) => c.id === a.id)
                      return (
                        <button key={a.id} type="button" onClick={() => toggleAsset(a)} className={clsx('tag', on && 'tag-ph')} aria-pressed={on} title={`${a.name} · ${formatCompact(a.marketCap)} · ${a.narratives.join(', ')}`}>
                          {a.symbol}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </section>
            </div>

            <section className="frame window-in">
              <div className="frame-head">
                <b>03</b>
                <span>weights</span>
                <span className="ml-auto flex gap-1 normal-case tracking-normal">
                  {(['equal', 'cap', 'custom'] as const).map((w) => (
                    <button key={w} type="button" onClick={() => setWeighting(w)} className={clsx('tag', weighting === w && 'tag-ph')} aria-pressed={weighting === w} data-testid={`weighting-${w}`}>
                      {w}
                    </button>
                  ))}
                </span>
              </div>
              <div className="p-3">
                {picked.length === 0 && <div className="text-[0.68rem] text-mute">Pick a narrative or add assets to weight them.</div>}
                <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  {targets.map((c) => (
                    <li key={c.id} className="grid grid-cols-[4rem_1fr_3.5rem_1.2rem] items-center gap-2 text-[0.68rem]">
                      <span className="text-ink">{c.symbol}</span>
                      {weighting === 'custom' ? <input type="range" min={0} max={100} value={Math.round((picked.find((p) => p.id === c.id)?.weight ?? 0) * 100)} onChange={(e) => setCustomWeight(c.id, Number(e.target.value) / 100)} aria-label={`${c.symbol} weight`} /> : <Meter value={c.weight * 100} tone="ph" />}
                      <span className="num text-right">{(c.weight * 100).toFixed(1)}%</span>
                      <button type="button" onClick={() => toggleAsset({ id: c.id, symbol: c.symbol, name: c.name, price: 0, marketCap: c.marketCap, narratives: [] })} className="text-mute hover:text-red" aria-label={`Remove ${c.symbol}`}>
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
              <section className="frame window-in">
                <div className="frame-head">
                  <b>04</b>
                  <span>rebalancing</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 p-3 text-[0.68rem]">
                  {(['none', 'weekly', 'monthly', 'drift'] as const).map((r) => (
                    <button key={r} type="button" onClick={() => setRebalance(r)} className={clsx('tag', rebalance === r && 'tag-ph')} aria-pressed={rebalance === r} data-testid={`rebalance-${r}`}>
                      {r}
                    </button>
                  ))}
                  {rebalance === 'drift' && (
                    <label className="flex items-center gap-2 text-dim">
                      when a weight drifts
                      <input type="number" min={1} max={50} value={driftPct} onChange={(e) => setDriftPct(Math.max(1, Math.min(50, Number(e.target.value) || 10)))} className="w-14" aria-label="Drift threshold" /> pp
                    </label>
                  )}
                  <span className="ml-auto flex items-center gap-1">
                    window
                    {DAYS.map((d) => (
                      <button key={d} type="button" onClick={() => setDays(d)} className={clsx('tag', days === d && 'tag-ph')} aria-pressed={days === d}>
                        {d}d
                      </button>
                    ))}
                  </span>
                </div>
              </section>
              <div className="flex flex-wrap items-center gap-2 self-center">
                <button type="button" onClick={runBacktest} disabled={picked.length < MIN_CONSTITUENTS || testing} className="btn btn-solid" data-testid="forge-run">
                  <Play size={12} /> {testing ? 'running' : 'run backtest'}
                </button>
                <button type="button" onClick={saveIndex} disabled={picked.length < MIN_CONSTITUENTS} className="btn" data-testid="forge-save">
                  <Save size={12} /> save index
                </button>
              </div>
            </div>
            {savedNote && <div className="text-[0.68rem] text-ph">{savedNote}</div>}
            {testError && <ErrorBox title="BACKTEST FAILED">{testError}</ErrorBox>}
            {picked.length > 0 && picked.length < MIN_CONSTITUENTS && <div className="text-[0.68rem] text-amber">An index needs at least {MIN_CONSTITUENTS} constituents.</div>}

            {test && (
              <section className="frame window-in" data-testid="backtest">
                <div className="frame-head">
                  <b>05</b>
                  <span>
                    {test.def.name} · backtest {test.def.days}d · base {test.def.baseValue}
                  </span>
                  <span className="ml-auto normal-case tracking-normal">
                    <SourceTag state={test.state} label={test.note ?? `DefiLlama daily closes · ${formatStamp(test.at)}`} />
                  </span>
                </div>
                {test.series.stats ? (
                  <div className="p-3">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                      <Stat label="current value" value={test.series.points[test.series.points.length - 1]?.value.toFixed(2) ?? '—'} sub={`base ${test.def.baseValue}`} tone="ph" />
                      <Stat label="total return" value={<Change value={test.series.stats.totalReturnPct} />} sub={`${test.series.stats.days} days`} />
                      <Stat label="volatility" value={`${test.series.stats.volatilityPct.toFixed(0)}%`} sub="annualised" tone="amber" />
                      <Stat label="max drawdown" value={formatPct(test.series.stats.maxDrawdownPct, 1, false)} tone="red" />
                      <Stat label="best / worst day" value={<span><Change value={test.series.stats.bestDayPct} digits={1} /> / <Change value={test.series.stats.worstDayPct} digits={1} /></span>} />
                      <Stat label="rebalances" value={String(test.series.rebalances.length)} sub={test.def.rebalance === 'drift' ? `drift ≥ ${test.def.driftPct} pp` : test.def.rebalance} />
                    </div>
                    <div className="mt-3">
                      <LineChart series={chart} height={260} baseline={test.def.baseValue} markers={markers} />
                    </div>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <div className="overflow-x-auto">
                        <div className="label mb-1">composition · target → end of window</div>
                        <table className="tbl w-full text-[0.68rem]">
                          <thead>
                            <tr>
                              <th className="text-left">asset</th>
                              <th className="r">target</th>
                              <th className="r">end</th>
                              <th className="r">drift</th>
                            </tr>
                          </thead>
                          <tbody>
                            {test.def.constituents
                              .filter((c) => !test.series.missing.includes(c.id))
                              .map((c) => {
                                const end = test.series.weights[c.id] ?? 0
                                return (
                                  <tr key={c.id}>
                                    <td className="text-ink">{c.symbol}</td>
                                    <td className="r num">{(c.weight * 100).toFixed(1)}%</td>
                                    <td className="r num">{(end * 100).toFixed(1)}%</td>
                                    <td className={clsx('r num', Math.abs(end - c.weight) * 100 >= 5 ? 'text-amber' : 'text-mute')}>{((end - c.weight) * 100).toFixed(1)} pp</td>
                                  </tr>
                                )
                              })}
                          </tbody>
                        </table>
                        {test.series.missing.length > 0 && <div className="mt-1 text-[0.62rem] text-amber">left out, no daily history: {test.series.missing.join(', ')}</div>}
                      </div>
                      <div>
                        <div className="label mb-1">rebalance events</div>
                        {test.series.rebalances.length === 0 && <div className="text-[0.68rem] text-mute">None in the window.</div>}
                        <ul className="num max-h-48 overflow-auto text-[0.65rem] text-dim">
                          {test.series.rebalances.map((r) => (
                            <li key={r.t} className="border-b border-line/50 py-1">
                              {formatDate(r.t * 1000)} · {r.reason}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-3 text-[0.62rem] text-mute">
                          Method: units = base × weight ÷ price on day 0; value = Σ units × price; a rebalance resets the units to the target weights at that day&apos;s value. No fees, no slippage. Past values do not indicate future ones.{' '}
                          <Link href="/docs#forge" className="text-ph hover:underline">
                            docs
                          </Link>
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3">
                    <Empty title="NOT ENOUGH HISTORY">{test.series.missing.length ? `No daily history for ${test.series.missing.join(', ')}.` : 'The constituents share too few days of history.'}</Empty>
                  </div>
                )}
              </section>
            )}
            {!test && picked.length >= MIN_CONSTITUENTS && !testing && (
              <div className="flex flex-wrap items-center gap-2 text-[0.68rem] text-mute">
                <Tag>PREVIEW</Tag>
                {targets.length} constituents · {weighting} weights · {rebalance} rebalancing · {days}-day window. Run the backtest to value it.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
