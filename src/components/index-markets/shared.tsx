'use client'

import clsx from 'clsx'
import Link from 'next/link'
import { useState } from 'react'

import { Tag } from '@/components/ui/Tag'
import { formatAge, formatPrice, formatStamp } from '@/lib/format'
import type { Freshness } from '@/lib/index-markets/types'
import type { EngineStatus, MarketStatus } from '@/lib/index-markets/wire'

/** The figure that moves: remounts on every change so the flash animation runs, tinted by direction. */
export function PriceFlash({ value, className, format = formatPrice }: { value: number | null; className?: string; format?: (v: number) => string }) {
  const [prev, setPrev] = useState<{ value: number | null; dir: 'up' | 'down' | 'flat' }>({ value, dir: 'flat' })
  if (prev.value !== value) setPrev({ value, dir: value !== null && prev.value !== null ? (value > prev.value ? 'up' : value < prev.value ? 'down' : 'flat') : 'flat' })
  if (value === null) return <span className={clsx('num text-mute', className)}>—</span>
  return (
    <span key={`${value}`} className={clsx('num inline-block px-0.5', prev.dir === 'up' && 'flash-up', prev.dir === 'down' && 'flash-down', className)} data-dir={prev.dir}>
      {format(value)}
    </span>
  )
}

export const FRESHNESS_LABEL: Record<Freshness, string> = { live: 'LIVE', stale: 'STALE', degraded: 'DEGRADED', halted: 'HALTED', sample: 'SAMPLE DATA' }
const FRESHNESS_TONE: Record<Freshness, 'ph' | 'amber' | 'red' | 'mute'> = { live: 'ph', stale: 'amber', degraded: 'amber', halted: 'red', sample: 'amber' }

export function FreshnessTag({ freshness, status, title }: { freshness: Freshness; status?: MarketStatus; title?: string }) {
  if (status === 'pending') return <Tag tone="mute" title={title}>PENDING</Tag>
  return (
    <Tag tone={FRESHNESS_TONE[freshness]} title={title}>
      <span className={clsx('led', freshness === 'live' ? '' : freshness === 'halted' ? 'led-red' : 'led-amber', freshness === 'live' && 'pulse-led')} aria-hidden />
      {FRESHNESS_LABEL[freshness]}
    </Tag>
  )
}

/** The engine's own state line: mode, store, last tick. */
export function EngineLine({ engine, now, className }: { engine: EngineStatus | null; now: number; className?: string }) {
  if (!engine) return null
  return (
    <div className={clsx('flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.62rem] text-mute', className)} data-testid="index-engine">
      <span>
        engine <span className={engine.mode === 'live' ? 'text-ph' : 'text-amber'}>{engine.mode}</span>
      </span>
      <span title={engine.label}>store {engine.backend}</span>
      {engine.lastTickAt > 0 && now > 0 && <span suppressHydrationWarning>tick {formatAge(engine.lastTickAt, now)} ago · #{engine.tickCount}</span>}
      {engine.marketsAt > 0 && <span>quotes read {formatStamp(engine.marketsAt)}</span>}
      {engine.ledgerWrittenAt && <span>ledger written {formatStamp(engine.ledgerWrittenAt)}</span>}
      {engine.note && <span className="text-amber">{engine.note}</span>}
    </div>
  )
}

/** The banner every index screen carries when the figures are not live market information. */
export function ModeBanner({ engine, freshness }: { engine: EngineStatus | null; freshness?: Freshness }) {
  if (engine?.mode === 'sample')
    return (
      <p className="mb-3 border border-amber/60 bg-amber/5 p-3 text-xs text-amber" data-testid="index-sample-banner">
        DEVELOPMENT DATASET. The live price providers could not be read, so every index here is computed from the recorded sample dataset. Nothing on this screen is live market information; the engine stores none of it.
      </p>
    )
  if (freshness === 'halted')
    return (
      <p className="mb-3 border border-red/60 bg-red/5 p-3 text-xs text-red" data-testid="index-halted-banner">
        HALTED. A constituent has no acceptable price, or too much of the basket rests on carried prices. The mark shown values the missing constituents at their last recorded price; the market accepts reduce-only orders until its prices are fresh again.
      </p>
    )
  if (freshness === 'degraded') return <p className="mb-3 border border-amber/60 bg-amber/5 p-3 text-xs text-amber">DEGRADED. More than a tenth of the basket is valued at carried prices (no fresh quote for up to an hour). Scheduled rebalances wait until the prices are fresh.</p>
  return null
}

export function MarketLink({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={`/markets/${id}`} className={clsx('text-ink hover:text-ph', className)}>
      {children}
    </Link>
  )
}

export const tagline = 'ONE NARRATIVE. MULTIPLE ASSETS. ONE POSITION.'
export const philosophy = 'TRADE THE MARKET BEHIND THE TOKENS.'
