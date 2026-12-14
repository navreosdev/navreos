'use client'

import clsx from 'clsx'
import Link from 'next/link'
import { useState } from 'react'

import { PageHead } from '@/components/os/PageHead'
import { SnapshotStatus } from '@/components/os/SnapshotStatus'
import { Change } from '@/components/ui/Change'
import { Meter } from '@/components/ui/Meter'
import { Sparkline } from '@/components/ui/Sparkline'
import { ErrorBox, Loading, Stat } from '@/components/ui/States'
import { ClassTag, Tag } from '@/components/ui/Tag'
import { useSnapshot } from '@/hooks/use-snapshot'
import { formatCompact, formatPct, formatStamp } from '@/lib/format'
import type { Snapshot } from '@/lib/market-data/snapshot'
import { notablePairs } from '@/lib/narrative-engine/correlation'
import { downsample, maxDrawdown } from '@/lib/narrative-engine/math'
import type { NarrativeScore } from '@/lib/narrative-engine/types'

import { CorrelationGrid } from './CorrelationGrid'

const TABS = [
  ['momentum', 'MOMENTUM ANALYZER'],
  ['flow', 'CAPITAL FLOW MONITOR'],
  ['correlation', 'CORRELATION MATRIX'],
  ['volatility', 'VOLATILITY MONITOR'],
] as const
type Tab = (typeof TABS)[number][0]

const comp = (n: NarrativeScore, key: string) => n.components.find((c) => c.key === key)

/** The Quant Engine: four instruments over the same snapshot. */
export function QuantWorkspace() {
  const { snapshot, error, loading } = useSnapshot()
  const [tab, setTab] = useState<Tab>('momentum')
  const [focus, setFocus] = useState<string | null>(null)
  return (
    <div className="p-3 sm:p-4" data-testid="quant">
      <PageHead code="02" title="QUANT ENGINE" sub="Measurement. Each instrument reads one dimension of every narrative; the figures are the same ones the score is built from, with their formulas printed." right={<SnapshotStatus />} />
      <div className="mb-3 flex flex-wrap gap-1" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={clsx('btn btn-sm', tab === key && 'btn-solid')} data-testid={`tab-${key}`}>
            {label}
          </button>
        ))}
      </div>
      {error && !snapshot && <ErrorBox title="ENGINE OFFLINE">{error}</ErrorBox>}
      {loading && !snapshot && <Loading label="CALIBRATING" />}
      {snapshot && tab === 'momentum' && <Momentum s={snapshot} focus={focus} setFocus={setFocus} />}
      {snapshot && tab === 'flow' && <Flow s={snapshot} />}
      {snapshot && tab === 'correlation' && <Correlation s={snapshot} />}
      {snapshot && tab === 'volatility' && <Volatility s={snapshot} />}
    </div>
  )
}

function Momentum({ s, focus, setFocus }: { s: Snapshot; focus: string | null; setFocus: (id: string | null) => void }) {
  const rows = [...s.narratives].sort((a, b) => (comp(b, 'momentum')?.value ?? -1) - (comp(a, 'momentum')?.value ?? -1))
  const f = s.narratives.find((n) => n.id === focus) ?? rows[0]
  return (
    <div className="grid gap-3 xl:grid-cols-[3fr_2fr]">
      <div className="frame window-in">
        <div className="frame-head">
          <b>MOM</b>
          <span>momentum by narrative · relative to the universe</span>
          <span className="ml-auto normal-case tracking-normal text-mute">
            universe 24h <Change value={s.universe.change24h} /> · 7d <Change value={s.universe.change7d} />
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl w-full text-[0.7rem]" data-testid="momentum-table">
            <thead>
              <tr>
                <th className="text-left">narrative</th>
                <th className="text-left">momentum</th>
                <th className="r">1h</th>
                <th className="r">24h</th>
                <th className="r">7d</th>
                <th className="r">30d</th>
                <th className="r">vs universe 24h</th>
                <th>state</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((n) => {
                const c = comp(n, 'momentum')
                const rel = n.change24h !== null && s.universe.change24h !== null ? n.change24h - s.universe.change24h : null
                return (
                  <tr key={n.id} className={clsx(f?.id === n.id && 'bg-ph/10')} onMouseEnter={() => setFocus(n.id)}>
                    <td>
                      <Link href={`/radar/${n.id}`} className="text-ink hover:text-ph">
                        {n.name}
                      </Link>
                    </td>
                    <td>
                      <span className="flex items-center gap-2">
                        <Meter value={c?.value ?? null} className="w-20" />
                        <span className="num w-8">{c?.value === null || c?.value === undefined ? 'n/a' : c.value.toFixed(0)}</span>
                        <span className="num text-[0.6rem] text-mute">raw {c?.raw === null || c?.raw === undefined ? '—' : c.raw.toFixed(2)}</span>
                      </span>
                    </td>
                    <td className="r">
                      <Change value={n.change1h} />
                    </td>
                    <td className="r">
                      <Change value={n.change24h} />
                    </td>
                    <td className="r">
                      <Change value={n.change7d} />
                    </td>
                    <td className="r">
                      <Change value={n.change30d} />
                    </td>
                    <td className="r">
                      <Change value={rel} />
                    </td>
                    <td>
                      <ClassTag value={n.classification} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="border-t border-line p-2 text-[0.62rem] text-mute">momentum raw = 0.6 × 24h + 0.4 × (7d ÷ 3), cap-weighted, minus half the universe figure; value = 50 + 50 × tanh(raw ÷ 6).</div>
      </div>
      {f && (
        <div className="frame window-in">
          <div className="frame-head">
            <b>AST</b>
            <span>{f.name} · assets by 24h move</span>
          </div>
          <ul className="p-3">
            {[...f.assets]
              .sort((a, b) => (b.change24h ?? 0) - (a.change24h ?? 0))
              .map((a) => (
                <li key={a.id} className="grid grid-cols-[4.5rem_1fr_4rem_4rem] items-center gap-2 border-b border-line/50 py-1 text-[0.68rem]">
                  <span className="text-ink">{a.symbol}</span>
                  <span className="relative h-2 bg-line/60">
                    <i className={clsx('absolute top-0 h-2', (a.change24h ?? 0) >= 0 ? 'bg-ph left-1/2' : 'bg-red right-1/2')} style={{ width: `${Math.min(50, Math.abs(a.change24h ?? 0) * 2.5)}%` }} />
                  </span>
                  <Change value={a.change24h} className="text-right" />
                  <span className="num text-right text-mute">w {(a.weight * 100).toFixed(0)}%</span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Flow({ s }: { s: Snapshot }) {
  const rows = [...s.narratives].sort((a, b) => (comp(b, 'flow')?.value ?? -1) - (comp(a, 'flow')?.value ?? -1))
  const tvlSource = s.sources.find((x) => x.id === 'tvl')
  const covered = s.narratives.filter((n) => n.tvlCoverage > 0).length
  const totalTvl = s.narratives.reduce((a, n) => a + n.tvlUsd, 0)
  const totalDelta = s.narratives.reduce((a, n) => a + n.tvlChange24hUsd, 0)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start gap-3 border border-line bg-bg2/40 p-3 text-[0.7rem]" role="note" data-testid="flow-notice">
        <Tag tone={tvlSource?.state === 'live' ? 'ph' : 'amber'}>{tvlSource ? `TVL · ${tvlSource.state.toUpperCase()}` : 'TVL'}</Tag>
        <p className="max-w-3xl text-dim">
          Capital flow is measured as the 24-hour change in <span className="text-ink">value locked</span> across each basket&apos;s protocols and, for a network token, its chain, read from DefiLlama{tvlSource?.at ? ` (${formatStamp(tvlSource.at)})` : ''}. {covered} of {s.narratives.length} narratives have a protocol or chain that reports value locked; the others are not scored on this component and its weight goes to the rest. Exchange netflows and bridge transfers are not read.
        </p>
        <span className="num ml-auto text-right text-[0.65rem] text-mute">
          covered value locked <span className="text-ink">{formatCompact(totalTvl)}</span>
          <br />
          24h <span className={totalDelta >= 0 ? 'up' : 'down'}>{signed(totalDelta)}</span>
        </span>
      </div>
      <div className="frame window-in overflow-x-auto">
        <table className="tbl w-full text-[0.7rem]" data-testid="flow-table">
          <thead>
            <tr>
              <th className="text-left">narrative</th>
              <th className="text-left">capital flow</th>
              <th className="r">Δ value locked 24h</th>
              <th className="r">Δ USD</th>
              <th className="r">value locked</th>
              <th className="r">covered</th>
              <th className="text-left">largest sources</th>
              <th className="r">price-volume balance</th>
              <th className="r">24h volume</th>
              <th className="r">vol ÷ cap share</th>
              <th className="r">turnover</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((n) => {
              const c = comp(n, 'flow')
              const volShare = s.universe.volume24h > 0 ? n.volume24h / s.universe.volume24h : 0
              const capShare = s.universe.marketCap > 0 ? n.marketCap / s.universe.marketCap : 0
              const measured = c?.value !== null && c?.value !== undefined
              return (
                <tr key={n.id} data-testid="flow-row" data-measured={measured ? '1' : '0'}>
                  <td>
                    <Link href={`/radar/${n.id}`} className="text-ink hover:text-ph">
                      {n.name}
                    </Link>
                  </td>
                  <td>
                    <span className="flex items-center gap-2">
                      <Meter value={c?.value ?? null} className="w-24" />
                      <span className="num">{measured ? c.value!.toFixed(0) : 'n/a'}</span>
                    </span>
                  </td>
                  <td className={clsx('r num', (c?.raw ?? 0) >= 0 ? 'up' : 'down')}>{measured && c.raw !== null ? `${c.raw >= 0 ? '+' : ''}${c.raw.toFixed(2)}%` : '—'}</td>
                  <td className={clsx('r num', n.tvlChange24hUsd >= 0 ? 'up' : 'down')}>{measured ? signed(n.tvlChange24hUsd) : '—'}</td>
                  <td className="r num">{measured ? formatCompact(n.tvlUsd) : <span className="text-mute">none reported</span>}</td>
                  <td className="r num text-dim">
                    {n.tvlCoverage}/{n.assetCount}
                  </td>
                  <td className="max-w-[14rem] truncate text-dim" title={n.tvlSources.join(', ')}>
                    {n.tvlSources.length ? n.tvlSources.join(', ') : '—'}
                  </td>
                  <td className={clsx('r num', (n.volumeBalance ?? 0) >= 0 ? 'text-dim' : 'text-mute')}>{n.volumeBalance === null ? '—' : `${n.volumeBalance >= 0 ? '+' : ''}${(n.volumeBalance * 100).toFixed(0)}%`}</td>
                  <td className="r num">{formatCompact(n.volume24h)}</td>
                  <td className={clsx('r num', capShare > 0 && volShare / capShare > 1 ? 'text-ph' : 'text-dim')}>{capShare > 0 ? (volShare / capShare).toFixed(2) : '—'}</td>
                  <td className="r num">{(n.turnover * 100).toFixed(1)}%</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="border-t border-line p-2 text-[0.62rem] text-mute">
          Δ value locked = Σ (TVL now − TVL 24h ago) ÷ Σ TVL 24h ago over the basket&apos;s DefiLlama protocols (all versions summed; exchange and chain categories excluded) plus the chain itself for a network token; value = 50 + 50 × tanh(Δ% ÷ 3). The price-volume balance (Σ tanh(24h return ÷ 3) × volume ÷ Σ volume) is shown for context and is not scored. vol ÷ cap share above 1 means the narrative trades more than its size.
        </div>
      </div>
    </div>
  )
}

const signed = (usd: number) => `${usd >= 0 ? '+' : '−'}${formatCompact(Math.abs(usd))}`

function Correlation({ s }: { s: Snapshot }) {
  const pairs = notablePairs(s.correlation, 4)
  return (
    <div className="grid gap-3 xl:grid-cols-[3fr_1fr]">
      <div className="frame window-in p-3">
        <CorrelationGrid matrix={s.correlation} />
      </div>
      <div className="space-y-3">
        <div className="frame window-in">
          <div className="frame-head">
            <b>HI</b>
            <span>most correlated</span>
          </div>
          <ul className="p-3 text-[0.68rem]">
            {pairs.highest.map((p) => (
              <li key={`${p.a}${p.b}`} className="flex justify-between border-b border-line/50 py-1">
                <span className="text-dim">
                  {p.a} ↔ {p.b}
                </span>
                <span className="num text-ph">{p.value.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="frame window-in">
          <div className="frame-head">
            <b>LO</b>
            <span>least correlated</span>
          </div>
          <ul className="p-3 text-[0.68rem]">
            {pairs.lowest.map((p) => (
              <li key={`${p.a}${p.b}`} className="flex justify-between border-b border-line/50 py-1">
                <span className="text-dim">
                  {p.a} ↔ {p.b}
                </span>
                <span className={`num ${p.value < 0 ? 'text-red' : 'text-ink'}`}>{p.value.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[0.62rem] text-mute">A pair above 0.55 moves together closely enough that holding both adds little diversification; a negative pair moves apart.</p>
      </div>
    </div>
  )
}

function Volatility({ s }: { s: Snapshot }) {
  const rows = [...s.narratives].sort((a, b) => (b.volatility7d ?? -1) - (a.volatility7d ?? -1))
  const maxVol = Math.max(1, ...rows.map((n) => n.volatility7d ?? 0))
  const top = rows[0]
  const low = rows[rows.length - 1]
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="most volatile" value={top ? `${top.volatility7d?.toFixed(0) ?? '—'}%` : '—'} sub={top?.name} tone="amber" />
        <Stat label="least volatile" value={low ? `${low.volatility7d?.toFixed(0) ?? '—'}%` : '—'} sub={low?.name} tone="ph" />
        <Stat label="median" value={`${median(rows.map((n) => n.volatility7d ?? 0)).toFixed(0)}%`} sub="annualised, 7d hourly" />
        <Stat label="drawdowns ≥ 10%" value={String(rows.filter((n) => n.index7d.length > 2 && maxDrawdown(n.index7d) <= -10).length)} sub="within the last 7 days" tone="red" />
      </div>
      <div className="frame window-in overflow-x-auto">
        <table className="tbl w-full text-[0.7rem]" data-testid="volatility-table">
          <thead>
            <tr>
              <th className="text-left">narrative</th>
              <th className="text-left">volatility 7d (annualised)</th>
              <th className="r">max drawdown 7d</th>
              <th className="r">7d range</th>
              <th className="r">7d</th>
              <th>index</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((n) => {
              const dd = n.index7d.length > 2 ? maxDrawdown(n.index7d) : null
              const lo = n.index7d.length ? Math.min(...n.index7d) : null
              const hi = n.index7d.length ? Math.max(...n.index7d) : null
              return (
                <tr key={n.id}>
                  <td>
                    <Link href={`/radar/${n.id}`} className="text-ink hover:text-ph">
                      {n.name}
                    </Link>
                  </td>
                  <td>
                    <span className="flex items-center gap-2">
                      <Meter value={n.volatility7d === null ? null : (n.volatility7d / maxVol) * 100} tone={n.volatility7d !== null && n.volatility7d > 120 ? 'red' : n.volatility7d !== null && n.volatility7d > 70 ? 'amber' : 'ph'} className="w-24" />
                      <span className="num">{n.volatility7d === null ? 'n/a' : `${n.volatility7d.toFixed(0)}%`}</span>
                    </span>
                  </td>
                  <td className="r num down">{dd === null ? '—' : formatPct(dd, 1, false)}</td>
                  <td className="r num">{lo !== null && hi !== null ? `${lo.toFixed(1)} – ${hi.toFixed(1)}` : '—'}</td>
                  <td className="r">
                    <Change value={n.change7d} />
                  </td>
                  <td>
                    <Sparkline values={downsample(n.index7d, 40)} width={110} height={22} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="border-t border-line p-2 text-[0.62rem] text-mute">volatility = standard deviation of hourly log returns of the cap-weighted index × √(24 × 365). Drawdown and range read the same 7-day index, base 100.</div>
      </div>
    </div>
  )
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2
}
