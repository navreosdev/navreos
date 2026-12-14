'use client'

import clsx from 'clsx'
import { GitCompareArrows, LayoutGrid, List } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { PageHead } from '@/components/os/PageHead'
import { SnapshotStatus } from '@/components/os/SnapshotStatus'
import { Change } from '@/components/ui/Change'
import { Cells } from '@/components/ui/Meter'
import { Sparkline } from '@/components/ui/Sparkline'
import { ErrorBox, Loading } from '@/components/ui/States'
import { ClassTag, Tag } from '@/components/ui/Tag'
import { useSnapshot } from '@/hooks/use-snapshot'
import { formatCompact } from '@/lib/format'
import { CLASSIFICATION_NOTES } from '@/lib/narrative-engine/classify'
import { downsample } from '@/lib/narrative-engine/math'
import type { Classification, NarrativeScore } from '@/lib/narrative-engine/types'

import { NarrativeTable, type SortKey } from './NarrativeTable'
import { RadarCanvas } from './RadarCanvas'

const CLASSES: Classification[] = ['STRONG', 'ACCELERATING', 'EMERGING', 'WEAKENING', 'DECLINING']

const sorters: Record<SortKey, (a: NarrativeScore, b: NarrativeScore) => number> = {
  score: (a, b) => b.score - a.score,
  delta: (a, b) => (b.delta ?? -999) - (a.delta ?? -999),
  change24h: (a, b) => (b.change24h ?? -999) - (a.change24h ?? -999),
  change7d: (a, b) => (b.change7d ?? -999) - (a.change7d ?? -999),
  marketCap: (a, b) => b.marketCap - a.marketCap,
  volume24h: (a, b) => b.volume24h - a.volume24h,
}

/** The Narrative Radar: discovery. The radar canvas on one side, the ranked list on the other, filters and comparison. */
export function RadarWorkspace() {
  const { snapshot, error, loading } = useSnapshot()
  const [filter, setFilter] = useState<Classification | 'ALL'>('ALL')
  const [sort, setSort] = useState<SortKey>('score')
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [compare, setCompare] = useState<string[]>([])
  const [hover, setHover] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const toggleCompare = (id: string) => setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-4)))

  const all = snapshot?.narratives ?? []
  const rankOf = (id: string) => all.findIndex((n) => n.id === id) + 1
  const rows = all.filter((n) => filter === 'ALL' || n.classification === filter).sort(sorters[sort])
  const counts = all.reduce<Record<string, number>>((acc, n) => ({ ...acc, [n.classification]: (acc[n.classification] ?? 0) + 1 }), {})

  return (
    <div className="p-3 sm:p-4" data-testid="radar">
      <PageHead code="01" title="NARRATIVE RADAR" sub="Fourteen narratives, each a basket of public assets, scored 0–100 on momentum, volume, venue activity, attention, flow and cohesion. Strong narratives sit near the centre of the scan." right={<SnapshotStatus />} />
      {error && !snapshot && <ErrorBox title="RADAR OFFLINE">{error}</ErrorBox>}
      {loading && !snapshot && <Loading label="SCANNING" />}
      {snapshot && (
        <div className="grid gap-4 xl:grid-cols-[minmax(20rem,2fr)_3fr]">
          <div className="frame window-in">
            <div className="frame-head">
              <b>RDR</b>
              <span>live scan · {all.length} narratives</span>
              <span className="ml-auto normal-case tracking-normal">{snapshot.sample ? <Tag tone="amber">SAMPLE</Tag> : <Tag tone="ph">LIVE</Tag>}</span>
            </div>
            <RadarCanvas narratives={rows} correlation={snapshot.correlation} selected={selected ?? hover} onSelect={(id) => setSelected((s) => (s === id ? null : id))} className="h-[26rem] xl:h-[30rem]" />
            <div className="border-t border-line p-3 text-[0.68rem]">
              {(() => {
                const n = all.find((x) => x.id === (selected ?? hover))
                if (!n) return <span className="text-mute">Hover or click a blip. Lines join narratives whose hourly returns correlate above 0.55.</span>
                return (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link href={`/radar/${n.id}`} className="text-ink hover:text-ph">
                      {n.name}
                    </Link>
                    <span className="num text-ph">{n.score.toFixed(1)}</span>
                    <ClassTag value={n.classification} />
                    <span className="text-mute">
                      24h <Change value={n.change24h} /> · cap {formatCompact(n.marketCap)} · {n.assetCount} assets
                    </span>
                    <Link href={`/radar/${n.id}`} className="btn btn-sm ml-auto">
                      open
                    </Link>
                  </div>
                )
              })()}
            </div>
          </div>
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setFilter('ALL')} className={clsx('tag', filter === 'ALL' && 'tag-ph')} aria-pressed={filter === 'ALL'} data-testid="filter-ALL">
                ALL {all.length}
              </button>
              {CLASSES.map((c) => (
                <button key={c} type="button" onClick={() => setFilter(c)} className={clsx('tag', filter === c && 'tag-ph')} aria-pressed={filter === c} title={CLASSIFICATION_NOTES[c]} data-testid={`filter-${c}`}>
                  {c} {counts[c] ?? 0}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-1">
                <button type="button" onClick={() => setView('list')} className={clsx('btn btn-sm', view === 'list' && 'btn-solid')} aria-pressed={view === 'list'} aria-label="List view">
                  <List size={12} />
                </button>
                <button type="button" onClick={() => setView('grid')} className={clsx('btn btn-sm', view === 'grid' && 'btn-solid')} aria-pressed={view === 'grid'} aria-label="Grid view">
                  <LayoutGrid size={12} />
                </button>
              </div>
            </div>
            {view === 'list' ? (
              <div className="frame window-in">
                <NarrativeTable narratives={rows} rankOf={rankOf} compare={compare} onCompare={toggleCompare} highlight={selected ?? hover} onHover={setHover} sort={sort} onSort={setSort} />
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {rows.map((n) => (
                  <Link key={n.id} href={`/radar/${n.id}`} className="frame window-in flex flex-col gap-2 p-3 hover:border-ph2" onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="num text-[0.6rem] text-mute">#{String(rankOf(n.id)).padStart(2, '0')}</div>
                        <div className="text-sm font-semibold text-ink">{n.name}</div>
                      </div>
                      <ClassTag value={n.classification} />
                    </div>
                    <div className="flex items-end justify-between">
                      <span className="num display text-3xl text-ph">{n.score.toFixed(0)}</span>
                      <Sparkline values={downsample(n.index7d, 28)} width={96} height={28} />
                    </div>
                    <Cells value={n.score} count={20} />
                    <div className="grid grid-cols-3 gap-2 text-[0.62rem] text-mute">
                      <span>
                        24h <Change value={n.change24h} />
                      </span>
                      <span>
                        7d <Change value={n.change7d} />
                      </span>
                      <span className="num text-right text-dim">{formatCompact(n.marketCap)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
            {rows.length === 0 && <div className="mt-3 text-xs text-mute">No narrative is {filter} right now.</div>}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[0.68rem]">
              <GitCompareArrows size={13} className="text-mute" />
              <span className="text-mute">compare:</span>
              {compare.length === 0 && <span className="text-mute">tick two or more rows</span>}
              {compare.map((id) => (
                <button key={id} type="button" onClick={() => toggleCompare(id)} className="tag tag-ph" title="Remove">
                  {all.find((n) => n.id === id)?.name ?? id} ×
                </button>
              ))}
              {compare.length >= 2 && (
                <Link href={`/radar/compare?ids=${compare.join(',')}`} className="btn btn-sm btn-solid" data-testid="compare-go">
                  compare {compare.length}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
