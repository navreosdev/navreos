'use client'

import { ArrowLeft, Bot, GitCompareArrows } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

import { LineChart, type LineSpec } from '@/components/charts/LineChart'
import { CHART } from '@/components/charts/theme'
import { PageHead } from '@/components/os/PageHead'
import { Change } from '@/components/ui/Change'
import { Cells, Meter } from '@/components/ui/Meter'
import { Sparkline } from '@/components/ui/Sparkline'
import { ErrorBox, Loading, Stat } from '@/components/ui/States'
import { ClassTag, SourceTag, Tag } from '@/components/ui/Tag'
import { useSnapshot } from '@/hooks/use-snapshot'
import { formatCompact, formatPct, formatPrice, formatStamp } from '@/lib/format'
import type { DailyPoint } from '@/lib/market-data/defillama'
import type { SourceStatus } from '@/lib/market-data/snapshot'
import { CLASSIFICATION_NOTES } from '@/lib/narrative-engine/classify'
import { dailyNarrativeIndex } from '@/lib/narrative-engine/history-index'
import { maxDrawdown } from '@/lib/narrative-engine/math'
import type { NarrativeScore, SignalReading } from '@/lib/narrative-engine/types'
import { serializeWeights } from '@/lib/narrative-engine/weights'
import { useSettings } from '@/stores/settings'

import { ScoreBreakdown } from './ScoreBreakdown'

interface Detail {
  narrative: NarrativeScore
  history: Record<string, DailyPoint[]>
  historyAt: number
  historyState: 'live' | 'stale' | 'sample'
  historyNote: string | null
  signals: SignalReading[]
  snapshotAt: number
  sample: boolean
  sources: SourceStatus[]
  rank: number
  total: number
}

/** One narrative, end to end: score, transparency, history, assets, signals and the agent's reading. */
export function NarrativeDetail({ id }: { id: string }) {
  const weights = useSettings((s) => s.weights)
  const wkey = serializeWeights(weights)
  const [data, setData] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [days, setDays] = useState<90 | 180 | 365>(90)
  const { snapshot } = useSnapshot()

  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/narratives/${encodeURIComponent(id)}?w=${wkey}&days=${days}`, { cache: 'no-store', signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({ error: `HTTP ${r.status}` }))).error ?? `HTTP ${r.status}`)
        return (await r.json()) as Detail
      })
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return
        setError(e instanceof Error ? e.message : 'narrative unavailable')
      })
    return () => controller.abort()
  }, [id, wkey, days])

  // The hourly 7-day index, stamped backwards from the data timestamp.
  const hourly = useMemo<LineSpec[]>(() => {
    if (!data) return []
    const n = data.narrative.index7d.length
    const end = Math.floor(data.snapshotAt / 1000)
    return [{ id: 'index7d', color: CHART.ph, area: true, points: data.narrative.index7d.map((v, i) => ({ time: end - (n - 1 - i) * 3600, value: v })) }]
  }, [data])
  const daily = useMemo(() => (data ? dailyNarrativeIndex(data.narrative.assets, data.history) : null), [data])
  const dailySeries = useMemo<LineSpec[]>(() => (daily && daily.points.length ? [{ id: 'daily', color: CHART.amber, points: daily.points }] : []), [daily])
  const signalSeries = useMemo<LineSpec[]>(() => (data && data.signals.length >= 2 ? [{ id: 'score', color: CHART.ink, points: data.signals.map((s) => ({ time: Math.floor(s.at / 1000), value: s.score })) }] : []), [data])

  if (error && !data) {
    return (
      <div className="p-4">
        <ErrorBox title={error === 'unknown narrative' ? 'UNKNOWN NARRATIVE' : 'NARRATIVE UNAVAILABLE'}>
          {error}.{' '}
          <Link href="/radar" className="text-ph hover:underline">
            Back to the radar
          </Link>
        </ErrorBox>
      </div>
    )
  }
  if (!data) return <Loading label="DECODING NARRATIVE" />
  const n = data.narrative
  const dd = n.index7d.length > 2 ? maxDrawdown(n.index7d) : null
  const corrRow = snapshot ? snapshot.correlation.ids.indexOf(n.id) : -1
  const correlated = snapshot && corrRow >= 0 ? snapshot.correlation.ids.map((oid, j) => ({ id: oid, name: snapshot.correlation.names[j] as string, v: snapshot.correlation.matrix[corrRow]?.[j] ?? null })).filter((x) => x.id !== n.id && x.v !== null).sort((a, b) => (b.v as number) - (a.v as number)) : []

  return (
    <div className="p-3 sm:p-4" data-testid="narrative-detail">
      <Link href="/radar" className="mb-2 inline-flex items-center gap-1 text-[0.68rem] text-mute hover:text-ph">
        <ArrowLeft size={12} /> narrative radar
      </Link>
      <PageHead
        code={`01.${String(data.rank).padStart(2, '0')}`}
        title={n.name}
        sub={n.description}
        right={
          <>
            <SourceTag state={data.sample ? 'sample' : 'live'} label={`market rows ${formatStamp(data.snapshotAt)}`} />
            <Link href={`/radar/compare?ids=${n.id}`} className="btn btn-sm">
              <GitCompareArrows size={12} /> compare
            </Link>
            <Link href={`/agent?q=${encodeURIComponent(`analyze ${n.name}`)}`} className="btn btn-sm">
              <Bot size={12} /> ask the agent
            </Link>
          </>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <section className="frame window-in p-4">
          <div className="label">narrative strength score</div>
          <div className="mt-2 flex items-end gap-4">
            <span className="display num text-6xl text-ph glow" data-testid="detail-score">
              {n.score.toFixed(1)}
            </span>
            <div className="pb-2">
              <ClassTag value={n.classification} />
              <div className="mt-1 text-[0.65rem] text-mute">
                rank {data.rank} of {data.total}
                {n.delta !== null && (
                  <>
                    {' '}
                    · Δ24h <span className={n.delta >= 0 ? 'up' : 'down'}>{n.delta >= 0 ? '+' : ''}{n.delta.toFixed(1)}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <Cells value={n.score} count={25} className="mt-3" />
          <p className="mt-3 text-[0.68rem] text-dim">{CLASSIFICATION_NOTES[n.classification]}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stat label="market cap" value={formatCompact(n.marketCap)} sub={`${n.assetCount} assets`} />
            <Stat label="24h volume" value={formatCompact(n.volume24h)} sub={`turnover ${(n.turnover * 100).toFixed(1)}%`} />
            <Stat label="24h / 7d" value={<Change value={n.change24h} />} sub={<Change value={n.change7d} />} />
            <Stat label="30d" value={<Change value={n.change30d} />} sub={`1h ${formatPct(n.change1h)}`} />
            <Stat label="volatility 7d" value={n.volatility7d === null ? '—' : `${n.volatility7d.toFixed(0)}%`} sub="annualised, hourly index" tone="amber" />
            <Stat label="cohesion" value={n.cohesion === null ? '—' : n.cohesion.toFixed(2)} sub="mean pairwise correlation" />
            <Stat label="dominance" value={`${(n.dominance * 100).toFixed(0)}%`} sub={n.assets[0]?.symbol ?? '—'} />
            <Stat label="perp markets" value={String(n.perpCount)} sub={`OI ${formatCompact(n.perpOpenInterestUsd)}`} />
          </div>
        </section>

        <section className="frame window-in">
          <div className="frame-head">
            <b>TRN</b>
            <span>score transparency · weights {Object.values(data.narrative.components.map((c) => c.weight)).join('/')}</span>
            <Link href="/settings#weights" className="ml-auto normal-case tracking-normal text-mute hover:text-ph">
              change weights
            </Link>
          </div>
          <div className="p-3">
            <ScoreBreakdown narrative={n} />
          </div>
        </section>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <section className="frame window-in">
          <div className="frame-head">
            <b>IDX</b>
            <span>7-day hourly index · base 100</span>
            <span className="ml-auto normal-case tracking-normal text-mute">{dd !== null ? `max drawdown ${dd.toFixed(1)}%` : ''}</span>
          </div>
          <div className="p-2">{hourly[0] && hourly[0].points.length > 2 ? <LineChart series={hourly} height={220} timeVisible baseline={100} /> : <div className="p-4 text-xs text-mute">No hourly history for this basket.</div>}</div>
        </section>
        <section className="frame window-in">
          <div className="frame-head">
            <b>HST</b>
            <span>daily index · {days}d · today&apos;s cap weights</span>
            <span className="ml-auto flex items-center gap-1 normal-case tracking-normal">
              {([90, 180, 365] as const).map((d) => (
                <button key={d} type="button" onClick={() => setDays(d)} className={`tag ${days === d ? 'tag-ph' : ''}`} aria-pressed={days === d}>
                  {d}d
                </button>
              ))}
              <SourceTag state={data.historyState} label={data.historyNote ?? `DefiLlama daily closes, ${formatStamp(data.historyAt)}`} />
            </span>
          </div>
          <div className="p-2">
            {dailySeries.length ? <LineChart series={dailySeries} height={220} baseline={100} /> : <div className="p-4 text-xs text-mute">Daily history is not available for these assets.</div>}
            {daily && daily.skipped.length > 0 && <div className="px-2 pb-1 text-[0.62rem] text-mute">without history: {daily.skipped.join(', ')}</div>}
          </div>
        </section>
      </div>

      <section className="frame window-in mt-3">
        <div className="frame-head">
          <b>AST</b>
          <span>assets · cap-weighted basket</span>
          <span className="ml-auto normal-case tracking-normal text-mute">membership from {n.category ? `CoinGecko category "${n.category.name}"` : 'a curated list'}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl w-full text-[0.7rem]" data-testid="asset-table">
            <thead>
              <tr>
                <th className="text-left">asset</th>
                <th className="r">price</th>
                <th className="r">1h</th>
                <th className="r">24h</th>
                <th className="r">7d</th>
                <th className="r">30d</th>
                <th className="r">cap</th>
                <th className="r">vol 24h</th>
                <th className="r">weight</th>
                <th>7d</th>
                <th>perp</th>
              </tr>
            </thead>
            <tbody>
              {n.assets.map((a) => (
                <tr key={a.id}>
                  <td>
                    <span className="flex items-center gap-2">
                      {a.image && <Image src={a.image} alt="" width={16} height={16} className="h-4 w-4 rounded-none opacity-80 grayscale" unoptimized />}
                      <span className="text-ink">{a.symbol}</span>
                      <span className="hidden text-mute sm:inline">{a.name}</span>
                      {a.trending && <Tag tone="amber">TRENDING</Tag>}
                    </span>
                  </td>
                  <td className="r num">{formatPrice(a.price)}</td>
                  <td className="r">
                    <Change value={a.change1h} />
                  </td>
                  <td className="r">
                    <Change value={a.change24h} />
                  </td>
                  <td className="r">
                    <Change value={a.change7d} />
                  </td>
                  <td className="r">
                    <Change value={a.change30d} />
                  </td>
                  <td className="r num">{formatCompact(a.marketCap)}</td>
                  <td className="r num">{formatCompact(a.volume24h)}</td>
                  <td className="r">
                    <span className="flex items-center justify-end gap-2">
                      <Meter value={a.weight * 100} className="w-12" tone="ph" />
                      <span className="num w-10 text-right">{(a.weight * 100).toFixed(1)}%</span>
                    </span>
                  </td>
                  <td>
                    <Sparkline values={a.spark} width={64} height={18} />
                  </td>
                  <td>
                    {a.perp ? (
                      <Link href={`/perps?m=${a.perp}`} className="tag tag-ph hover:bg-ph/20">
                        {a.perp}
                      </Link>
                    ) : (
                      <span className="text-mute">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <section className="frame window-in">
          <div className="frame-head">
            <b>COR</b>
            <span>correlated narratives · 7d</span>
          </div>
          <ul className="p-3 text-[0.7rem]">
            {correlated.length === 0 && <li className="text-mute">Not enough hourly data to correlate.</li>}
            {correlated.slice(0, 6).map((c) => (
              <li key={c.id} className="flex items-center justify-between border-b border-line/60 py-1">
                <Link href={`/radar/compare?ids=${n.id},${c.id}`} className="text-ink hover:text-ph">
                  {c.name}
                </Link>
                <span className={`num ${(c.v as number) >= 0.55 ? 'text-ph' : (c.v as number) < 0 ? 'text-red' : 'text-dim'}`}>{(c.v as number).toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="frame window-in">
          <div className="frame-head">
            <b>SIG</b>
            <span>stored score readings · {data.signals.length}</span>
          </div>
          <div className="p-2">
            {signalSeries.length ? <LineChart series={signalSeries} height={140} timeVisible precision={1} /> : <div className="p-2 text-[0.68rem] text-mute">Readings accumulate once every fresh market load while the server runs; the history starts here.</div>}
            {data.signals.length > 0 && (
              <ul className="num mt-1 max-h-28 overflow-auto text-[0.62rem] text-dim">
                {[...data.signals]
                  .reverse()
                  .slice(0, 12)
                  .map((s) => (
                    <li key={s.at} className="flex justify-between border-b border-line/40 py-0.5">
                      <span>{formatStamp(s.at)}</span>
                      <span className="text-ink">{s.score.toFixed(1)}</span>
                      <span>vol {formatCompact(s.volume24h)}</span>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </section>
        <AgentReading name={n.name} />
      </div>
    </div>
  )
}

function AgentReading({ name }: { name: string }) {
  const [text, setText] = useState<string | null>(null)
  const [engine, setEngine] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const weights = useSettings((s) => s.weights)
  const ask = () => {
    setBusy(true)
    setError(null)
    fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: `analyze ${name}`, weights: serializeWeights(weights) }) })
      .then(async (r) => {
        const j = (await r.json()) as { text?: string; engine?: string; error?: string }
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`)
        setText(j.text ?? '')
        setEngine(j.engine ?? null)
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'the agent could not answer'))
      .finally(() => setBusy(false))
  }
  return (
    <section className="frame window-in" data-testid="agent-reading">
      <div className="frame-head">
        <b>AGT</b>
        <span>ai quant agent</span>
        {engine && (
          <span className="ml-auto normal-case tracking-normal">
            <Tag tone={engine === 'limited' ? 'amber' : 'ph'}>{engine === 'limited' ? 'LIMITED MODE' : engine.toUpperCase()}</Tag>
          </span>
        )}
      </div>
      <div className="p-3 text-[0.68rem]">
        {!text && !busy && (
          <>
            <p className="text-dim">The agent explains this score from the same snapshot you see here; it reasons only from the data block it is given.</p>
            <button type="button" className="btn btn-sm mt-2" onClick={ask} data-testid="agent-explain">
              <Bot size={12} /> explain this narrative
            </button>
          </>
        )}
        {busy && <div className="label cursor">analysing</div>}
        {error && <div className="text-red">{error}</div>}
        {text && <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-[inherit] leading-relaxed text-ink">{text}</pre>}
      </div>
    </section>
  )
}
