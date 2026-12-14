'use client'

import clsx from 'clsx'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import type { CorrelationMatrix } from '@/lib/narrative-engine/correlation'

const short = (name: string) => {
  const words = name.split(' ')
  if (words.length === 1) return name.slice(0, 7)
  return words.map((w) => w[0]).join('').slice(0, 4)
}

function cellColor(v: number | null): string {
  if (v === null) return 'transparent'
  if (v >= 0) return `rgba(57,255,120,${(0.08 + v * 0.55).toFixed(2)})`
  return `rgba(255,85,85,${(0.08 + -v * 0.55).toFixed(2)})`
}

/**
 * The correlation matrix of narrative indices. Hovering a cell highlights its row and column and prints the
 * pair; clicking opens the comparison of the two narratives.
 */
export function CorrelationGrid({ matrix, dense = false, className }: { matrix: CorrelationMatrix; dense?: boolean; className?: string }) {
  const router = useRouter()
  const [hover, setHover] = useState<[number, number] | null>(null)
  const n = matrix.ids.length
  if (n === 0) return <div className="text-xs text-mute">Not enough hourly history to correlate the narratives yet.</div>
  const pair = hover ? { a: matrix.names[hover[0]] as string, b: matrix.names[hover[1]] as string, v: matrix.matrix[hover[0]]?.[hover[1]] ?? null } : null
  const label = dense ? '4.5rem' : '9rem'
  return (
    <div className={clsx('min-w-0', className)} data-testid="correlation-grid">
      <div className="overflow-x-auto">
        <div className="grid gap-px" style={{ gridTemplateColumns: `${label} repeat(${n}, minmax(${dense ? '1.4rem' : '2.1rem'}, 1fr))`, minWidth: dense ? undefined : `${9 + n * 2.1}rem` }}>
          <div />
          {matrix.names.map((name, j) => (
            <div key={name} className={clsx('truncate text-center text-[0.58rem] text-mute', hover && hover[1] === j && 'text-ph')} title={name}>
              {short(name)}
            </div>
          ))}
          {matrix.names.map((name, i) => (
            <RowCells key={name} i={i} name={name} matrix={matrix} hover={hover} dense={dense} onHover={setHover} onPick={(j) => router.push(`/radar/compare?ids=${matrix.ids[i]},${matrix.ids[j]}`)} />
          ))}
        </div>
      </div>
      <div className="mt-2 h-4 text-[0.65rem] text-dim" aria-live="polite">
        {pair ? (
          <>
            <span className="text-ink">{pair.a}</span> ↔ <span className="text-ink">{pair.b}</span> · r = <span className="num text-ph">{pair.v === null ? 'n/a' : pair.v.toFixed(2)}</span> · click to compare
          </>
        ) : (
          'Pearson correlation of hourly returns over the last 7 days. Hover a cell.'
        )}
      </div>
    </div>
  )
}

function RowCells({ i, name, matrix, hover, dense, onHover, onPick }: { i: number; name: string; matrix: CorrelationMatrix; hover: [number, number] | null; dense: boolean; onHover: (h: [number, number] | null) => void; onPick: (j: number) => void }) {
  const row = matrix.matrix[i] ?? []
  return (
    <>
      <div className={clsx('truncate pr-2 text-right text-[0.6rem] text-mute', hover && hover[0] === i && 'text-ph')} title={name}>
        {dense ? short(name) : name}
      </div>
      {row.map((v, j) => {
        const lit = hover && (hover[0] === i || hover[1] === j)
        return (
          <button
            key={j}
            type="button"
            disabled={i === j}
            onMouseEnter={() => onHover([i, j])}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover([i, j])}
            onBlur={() => onHover(null)}
            onClick={() => i !== j && onPick(j)}
            aria-label={`${name} and ${matrix.names[j]}: ${v === null ? 'no data' : v.toFixed(2)}`}
            className={clsx('num flex items-center justify-center border border-bg text-[0.58rem] transition-opacity', dense ? 'h-5' : 'h-7', i === j ? 'text-mute' : 'text-ink hover:border-ph', hover && !lit && 'opacity-40')}
            style={{ background: i === j ? '#0d1b11' : cellColor(v) }}
          >
            {i === j ? '·' : v === null ? '' : dense ? '' : v.toFixed(2).replace(/^(-?)0\./, '$1.')}
          </button>
        )
      })}
    </>
  )
}
