'use client'

import clsx from 'clsx'
import Link from 'next/link'

import { Change } from '@/components/ui/Change'
import { Cells } from '@/components/ui/Meter'
import { Sparkline } from '@/components/ui/Sparkline'
import { ClassTag } from '@/components/ui/Tag'
import { formatCompact } from '@/lib/format'
import { downsample } from '@/lib/narrative-engine/math'
import type { NarrativeScore } from '@/lib/narrative-engine/types'

export type SortKey = 'score' | 'delta' | 'change24h' | 'change7d' | 'marketCap' | 'volume24h'

interface Props {
  narratives: NarrativeScore[]
  rankOf: (id: string) => number
  compare?: string[]
  onCompare?: (id: string) => void
  highlight?: string | null
  onHover?: (id: string | null) => void
  sort?: SortKey
  onSort?: (key: SortKey) => void
}

const HEAD: { key: SortKey; label: string; className?: string }[] = [
  { key: 'score', label: 'score' },
  { key: 'delta', label: 'Δ24h', className: 'r' },
  { key: 'change24h', label: '24h', className: 'r' },
  { key: 'change7d', label: '7d', className: 'r' },
  { key: 'marketCap', label: 'cap', className: 'r' },
  { key: 'volume24h', label: 'vol 24h', className: 'r' },
]

/** The ranked list of narratives with the figures that drive the score and a compare selector. */
export function NarrativeTable({ narratives, rankOf, compare = [], onCompare, highlight, onHover, sort = 'score', onSort }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="tbl w-full text-[0.7rem]" data-testid="narrative-table">
        <thead>
          <tr>
            <th className="w-8">#</th>
            <th className="text-left">narrative</th>
            {HEAD.map((h) => (
              <th key={h.key} className={clsx(h.className, 'whitespace-nowrap')}>
                <button type="button" onClick={() => onSort?.(h.key)} className={clsx('uppercase tracking-[0.1em] hover:text-ph', sort === h.key && 'text-ph')} aria-sort={sort === h.key ? 'descending' : undefined}>
                  {h.label}
                  {sort === h.key ? ' ▾' : ''}
                </button>
              </th>
            ))}
            <th className="r">assets</th>
            <th>7d</th>
            {onCompare && <th className="w-10">cmp</th>}
          </tr>
        </thead>
        <tbody>
          {narratives.map((n) => {
            const lit = highlight === n.id
            return (
              <tr key={n.id} className={clsx(lit && 'bg-ph/10')} onMouseEnter={() => onHover?.(n.id)} onMouseLeave={() => onHover?.(null)} data-testid="narrative-row">
                <td className="num text-mute">{String(rankOf(n.id)).padStart(2, '0')}</td>
                <td>
                  <Link href={`/radar/${n.id}`} className="flex flex-wrap items-center gap-2 text-ink hover:text-ph">
                    <span className="font-semibold">{n.name}</span>
                    <ClassTag value={n.classification} />
                  </Link>
                </td>
                <td>
                  <span className="flex items-center gap-2">
                    <span className="num w-9 text-ph">{n.score.toFixed(1)}</span>
                    <Cells value={n.score} />
                  </span>
                </td>
                <td className="r num">{n.delta === null ? <span className="text-mute">—</span> : <span className={n.delta >= 0 ? 'up' : 'down'}>{n.delta >= 0 ? '+' : ''}{n.delta.toFixed(1)}</span>}</td>
                <td className="r">
                  <Change value={n.change24h} />
                </td>
                <td className="r">
                  <Change value={n.change7d} />
                </td>
                <td className="r num">{formatCompact(n.marketCap)}</td>
                <td className="r num">{formatCompact(n.volume24h)}</td>
                <td className="r num text-dim">
                  {n.assetCount}
                  <span className="text-mute"> · {n.perpCount}p</span>
                </td>
                <td>
                  <Sparkline values={downsample(n.index7d, 28)} width={72} height={20} />
                </td>
                {onCompare && (
                  <td className="text-center">
                    <input type="checkbox" aria-label={`Compare ${n.name}`} checked={compare.includes(n.id)} onChange={() => onCompare(n.id)} className="accent-ph" />
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
