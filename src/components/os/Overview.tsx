'use client'

import clsx from 'clsx'
import Link from 'next/link'
import { useState } from 'react'

import { PriceFlash } from '@/components/index-markets/shared'
import { Panel } from '@/components/os/Panel'
import { SnapshotStatus } from '@/components/os/SnapshotStatus'
import { CorrelationGrid } from '@/components/quant/CorrelationGrid'
import { RadarCanvas } from '@/components/radar/RadarCanvas'
import { Change } from '@/components/ui/Change'
import { Cells, Meter } from '@/components/ui/Meter'
import { ErrorBox, Loading, Stat } from '@/components/ui/States'
import { ClassTag, Tag } from '@/components/ui/Tag'
import { useNow } from '@/hooks/use-clock'
import { useIndexMarkets } from '@/hooks/use-index-markets'
import { usePerps } from '@/hooks/use-perps'
import { useSnapshot } from '@/hooks/use-snapshot'
import { useSolanaStatus } from '@/hooks/use-solana'
import { useSyslog } from '@/hooks/use-syslog'
import { formatClock, formatCompact, formatPct, formatPrice, formatRate } from '@/lib/format'
import type { NarrativeScore } from '@/lib/narrative-engine/types'
import { usePaper } from '@/stores/paper'

const PANELS = [
  ['01', 'MARKET OVERVIEW'],
  ['02', 'NARRATIVE RADAR'],
  ['03', 'TOP SIGNALS'],
  ['04', 'MOMENTUM'],
  ['05', 'CAPITAL FLOW'],
  ['06', 'CORRELATION'],
  ['09', 'INDEX MARKETS'],
  ['07', 'PERPETUAL MARKETS'],
  ['08', 'SYSTEM LOGS'],
] as const

type Code = (typeof PANELS)[number][0]

/** The Overview workspace: eight numbered panels, each switchable and maximisable. */
export function Overview() {
  const { snapshot, error, loading } = useSnapshot()
  const [hidden, setHidden] = useState<Code[]>([])
  const [max, setMax] = useState<Code | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const toggleHidden = (c: Code) => setHidden((h) => (h.includes(c) ? h.filter((x) => x !== c) : [...h, c]))
  const toggleMax = (c: Code) => setMax((m) => (m === c ? null : c))
  const show = (c: Code) => (max ? max === c : !hidden.includes(c))
  const panel = (code: Code, title: string, body: React.ReactNode, right?: React.ReactNode, className?: string) =>
    show(code) ? (
      <Panel key={code} code={code} title={title} right={right} maximised={max === code} onToggle={() => toggleMax(code)} className={clsx(max === code ? 'col-span-full min-h-[70vh]' : className, 'window-in')}>
        {body}
      </Panel>
    ) : null

  return (
    <div className="p-3 sm:p-4" data-testid="overview">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="label mr-2">
          <span className="text-ph">00</span> · overview
        </div>
        {PANELS.map(([code, title]) => (
          <button key={code} type="button" onClick={() => toggleHidden(code)} className={clsx('tag', !hidden.includes(code) && 'tag-ph')} aria-pressed={!hidden.includes(code)} title={`${hidden.includes(code) ? 'Show' : 'Hide'} ${title}`} data-testid={`panel-toggle-${code}`}>
            {code}
          </button>
        ))}
        <div className="ml-auto">
          <SnapshotStatus compact />
        </div>
      </div>
      {error && !snapshot && <ErrorBox title="SNAPSHOT UNAVAILABLE">{error}</ErrorBox>}
      {loading && !snapshot && <Loading label="LOADING MARKET INTELLIGENCE" />}
      {snapshot && (
        <div className={clsx('grid gap-3', !max && 'md:grid-cols-2 xl:grid-cols-4')}>
          {panel('01', 'MARKET OVERVIEW', <MarketOverview s={snapshot} />, undefined, 'xl:col-span-2')}
          {panel(
            '02',
            'NARRATIVE RADAR',
            <div className="flex h-full flex-col">
              <RadarCanvas narratives={snapshot.narratives} correlation={snapshot.correlation} selected={selected} onSelect={setSelected} className={max === '02' ? 'h-[60vh]' : 'h-64'} dense={max !== '02'} />
              <RadarFoot s={snapshot} selected={selected} />
            </div>,
            <Tag tone="ph">LIVE SCAN</Tag>,
            'xl:col-span-2 xl:row-span-2',
          )}
          {panel('03', 'TOP SIGNALS', <TopSignals s={snapshot} />, undefined, 'xl:col-span-2')}
          {panel('04', 'MOMENTUM', <Bars s={snapshot} component="momentum" sub={(n) => `${formatPct(n.change24h)} · 7d ${formatPct(n.change7d)}`} />)}
          {panel('05', 'CAPITAL FLOW', <Bars s={snapshot} component="flow" sub={(n) => (n.tvlCoverage > 0 ? `value locked ${formatCompact(n.tvlUsd)} · 24h ${n.tvlChange24hUsd >= 0 ? '+' : '−'}${formatCompact(Math.abs(n.tvlChange24hUsd))}` : 'no protocol or chain in this basket reports value locked')} />, <Tag tone="ph" title="24h change in value locked across each basket's protocols and chains, read from DefiLlama.">TVL · DEFILLAMA</Tag>)}
          {panel('06', 'CORRELATION', <CorrelationGrid matrix={snapshot.correlation} dense={max !== '06'} />, undefined, 'xl:col-span-2')}
          {panel('09', 'INDEX MARKETS', <IndexPanel />, <Tag tone="amber">PAPER</Tag>, 'xl:col-span-2')}
          {panel('07', 'PERPETUAL MARKETS', <PerpPanel />, undefined, 'xl:col-span-2')}
          {panel('08', 'SYSTEM LOGS', <SystemLogs />, undefined, 'xl:col-span-2')}
        </div>
      )}
    </div>
  )
}

function MarketOverview({ s }: { s: NonNullable<ReturnType<typeof useSnapshot>['snapshot']> }) {
  const classes = s.narratives.reduce<Record<string, number>>((acc, n) => ({ ...acc, [n.classification]: (acc[n.classification] ?? 0) + 1 }), {})
  const by24 = [...s.narratives].sort((a, b) => (b.change24h ?? 0) - (a.change24h ?? 0))
  const perpOi = s.perps.reduce((a, p) => a + p.openInterestUsd, 0)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="universe cap" value={formatCompact(s.universe.marketCap)} sub={`${s.universe.assetCount} assets`} tone="ph" />
        <Stat label="24h volume" value={formatCompact(s.universe.volume24h)} sub={`median turnover ${(s.universe.medianTurnover * 100).toFixed(1)}%`} />
        <Stat label="universe 24h" value={<Change value={s.universe.change24h} />} sub={<span>7d <Change value={s.universe.change7d} /></span>} />
        <Stat label="perp open interest" value={formatCompact(perpOi)} sub={`${s.perps.length} markets · Pacifica`} />
      </div>
      <div className="flex flex-wrap gap-2 text-[0.65rem]">
        {(['STRONG', 'ACCELERATING', 'EMERGING', 'WEAKENING', 'DECLINING'] as const).map((c) => (
          <span key={c} className="flex items-center gap-1">
            <ClassTag value={c} />
            <span className="num text-dim">{classes[c] ?? 0}</span>
          </span>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="label mb-1">leading 24h</div>
          {by24.slice(0, 3).map((n) => (
            <Row key={n.id} n={n} />
          ))}
        </div>
        <div>
          <div className="label mb-1">lagging 24h</div>
          {by24
            .slice(-3)
            .reverse()
            .map((n) => (
              <Row key={n.id} n={n} />
            ))}
        </div>
      </div>
    </div>
  )
}

function Row({ n }: { n: NarrativeScore }) {
  return (
    <Link href={`/radar/${n.id}`} className="flex items-center justify-between gap-2 border-b border-line/60 py-1 text-[0.7rem] hover:text-ph">
      <span className="truncate text-ink">{n.name}</span>
      <Change value={n.change24h} />
    </Link>
  )
}

function RadarFoot({ s, selected }: { s: NonNullable<ReturnType<typeof useSnapshot>['snapshot']>; selected: string | null }) {
  const n = s.narratives.find((x) => x.id === selected) ?? s.narratives[0]
  if (!n) return null
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2 text-[0.68rem]">
      <span className="text-mute">{selected ? 'selected' : 'strongest'}</span>
      <Link href={`/radar/${n.id}`} className="text-ink hover:text-ph">
        {n.name}
      </Link>
      <span className="num text-ph">{n.score.toFixed(1)}</span>
      <ClassTag value={n.classification} />
      <span className="ml-auto text-mute">click a blip · distance = 100 − score</span>
    </div>
  )
}

function TopSignals({ s }: { s: NonNullable<ReturnType<typeof useSnapshot>['snapshot']> }) {
  return (
    <ol className="space-y-1.5" data-testid="top-signals">
      {s.narratives.slice(0, 6).map((n, i) => (
        <li key={n.id}>
          <Link href={`/radar/${n.id}`} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-2 text-[0.7rem] hover:text-ph sm:grid-cols-[1.5rem_1fr_6rem_4rem_auto]">
            <span className="num text-mute">{String(i + 1).padStart(2, '0')}</span>
            <span className="truncate text-ink">{n.name}</span>
            <Cells value={n.score} className="hidden sm:inline-flex" />
            <span className="num hidden text-right text-ph sm:inline">{n.score.toFixed(1)}</span>
            <span className="flex items-center gap-2">
              <ClassTag value={n.classification} />
              {n.delta !== null && <span className={`num text-[0.62rem] ${n.delta >= 0 ? 'up' : 'down'}`}>{n.delta >= 0 ? '+' : ''}{n.delta.toFixed(1)}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  )
}

function Bars({ s, component, sub }: { s: NonNullable<ReturnType<typeof useSnapshot>['snapshot']>; component: 'momentum' | 'flow'; sub: (n: NarrativeScore) => string }) {
  const rows = s.narratives
    .map((n) => ({ n, c: n.components.find((c) => c.key === component) }))
    .sort((a, b) => (b.c?.value ?? -1) - (a.c?.value ?? -1))
  return (
    <ul className="space-y-1.5">
      {rows.map(({ n, c }) => (
        <li key={n.id} className="grid grid-cols-[6.5rem_1fr_2.2rem] items-center gap-2 text-[0.65rem]">
          <Link href={`/radar/${n.id}`} className="truncate text-dim hover:text-ph" title={`${n.name}: ${sub(n)}`}>
            {n.name}
          </Link>
          <Meter value={c?.value ?? null} />
          <span className="num text-right text-ink">{c?.value === null || c?.value === undefined ? 'n/a' : c.value.toFixed(0)}</span>
        </li>
      ))}
    </ul>
  )
}

function IndexPanel() {
  const { markets, engine, error } = useIndexMarkets()
  const rows = [...markets].sort((a, b) => (b.narrativeScore ?? -1) - (a.narrativeScore ?? -1)).slice(0, 8)
  if (rows.length === 0) return error ? <ErrorBox title="INDEX ENGINE UNREACHABLE">{error}</ErrorBox> : <Loading label="VALUING BASKETS" />
  return (
    <div className="overflow-x-auto" data-testid="overview-index-panel">
      <table className="tbl w-full text-[0.68rem]">
        <thead>
          <tr>
            <th className="text-left">index perp</th>
            <th className="r">mark</th>
            <th className="r">24h</th>
            <th className="r">funding/h</th>
            <th className="r">strength</th>
            <th className="text-left">state</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id}>
              <td>
                <Link href={`/markets/${m.id}`} className="text-ink hover:text-ph">
                  {m.name}
                  <span className="ml-1 text-mute">{m.perpSymbol}</span>
                </Link>
              </td>
              <td className="r">
                <PriceFlash value={m.price} className="text-ph" />
              </td>
              <td className="r">
                <Change value={m.change24h} />
              </td>
              <td className={`r num ${m.funding && m.funding.rate > 0 ? 'text-amber' : 'text-ph2'}`}>{m.funding ? formatRate(m.funding.rate) : '—'}</td>
              <td className="r num">{m.narrativeScore !== null ? m.narrativeScore.toFixed(0) : '—'}</td>
              <td className={m.freshness === 'live' ? 'text-ph' : m.freshness === 'halted' ? 'text-red' : 'text-amber'}>{m.status === 'pending' ? 'pending' : m.freshness}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 text-[0.62rem] text-mute">
        {engine ? `engine ${engine.mode} · store ${engine.backend}` : ''} · basket perpetuals on the index engine ·{' '}
        <Link href="/markets" className="text-ph hover:underline">
          open index markets
        </Link>
      </div>
    </div>
  )
}

function PerpPanel() {
  const { markets, state, streamStatus } = usePerps()
  const rows = markets.slice(0, 8)
  if (rows.length === 0) return state === 'off' ? <ErrorBox title="VENUE UNREACHABLE" /> : <Loading label="READING VENUE" />
  return (
    <div className="overflow-x-auto">
      <table className="tbl w-full text-[0.68rem]">
        <thead>
          <tr>
            <th className="text-left">market</th>
            <th className="r">mark</th>
            <th className="r">24h</th>
            <th className="r">funding/h</th>
            <th className="r">open interest</th>
            <th className="r">vol 24h</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.symbol}>
              <td>
                <Link href={`/perps?m=${m.symbol}`} className="text-ink hover:text-ph">
                  {m.symbol}
                  <span className="text-mute">-PERP</span>
                </Link>
              </td>
              <td className="r num text-ph">{formatPrice(m.mark)}</td>
              <td className="r">
                <Change value={m.change24h} />
              </td>
              <td className={`r num ${m.funding > 0 ? 'text-amber' : 'text-ph2'}`}>{formatRate(m.funding)}</td>
              <td className="r num">{formatCompact(m.openInterestUsd)}</td>
              <td className="r num">{formatCompact(m.volume24h)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 text-[0.62rem] text-mute">
        stream {streamStatus} · {state} · Pacifica on Solana ·{' '}
        <Link href="/perps" className="text-ph hover:underline">
          open the perp terminal
        </Link>
      </div>
    </div>
  )
}

function SystemLogs() {
  const lines = useSyslog()
  const paper = usePaper((s) => s.log)
  const { status: sol } = useSolanaStatus()
  const now = useNow()
  const merged = [...lines.map((l) => ({ at: l.at, kind: l.kind, text: l.text, id: `s${l.id}` })), ...paper.map((p, i) => ({ at: p.at, kind: 'paper' as const, text: p.text, id: `p${i}` }))].sort((a, b) => b.at - a.at).slice(0, 24)
  return (
    <div className="num max-h-72 overflow-auto text-[0.66rem] leading-relaxed" data-testid="system-logs">
      <div className="text-mute" suppressHydrationWarning>
        [{now ? formatClock(now) : '--:--:--'}] sys · clock UTC{sol ? ` · solana slot ${sol.slot.toLocaleString('en-US')} · ${sol.tps} tps` : ''}
      </div>
      {merged.length === 0 && <div className="text-mute">waiting for events…</div>}
      {merged.map((l) => (
        <div key={l.id} className="flex gap-2">
          <span className="shrink-0 text-mute">[{formatClock(l.at)}]</span>
          <span className={clsx('shrink-0 w-10', l.kind === 'paper' ? 'text-amber' : l.kind === 'wallet' ? 'text-ink' : 'text-ph2')}>{l.kind}</span>
          <span className="text-dim">{l.text}</span>
        </div>
      ))}
    </div>
  )
}
