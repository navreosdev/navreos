'use client'

import Link from 'next/link'
import { useState } from 'react'

import { RadarCanvas } from '@/components/radar/RadarCanvas'
import { Led, toneForState } from '@/components/ui/Led'
import { SourceTag } from '@/components/ui/Tag'
import { useNow } from '@/hooks/use-clock'
import { usePerps } from '@/hooks/use-perps'
import { useSnapshot } from '@/hooks/use-snapshot'
import { useSolanaStatus } from '@/hooks/use-solana'
import { formatAge, formatClock, formatCompact, formatPct, toneOf } from '@/lib/format'

import { Ticker } from './Ticker'

export function Hero() {
  const { snapshot, error, loading } = useSnapshot()
  const perps = usePerps()
  const { status: sol } = useSolanaStatus()
  const now = useNow()
  const [selected, setSelected] = useState<string | null>(null)
  const top = snapshot?.narratives[0] ?? null
  const picked = snapshot?.narratives.find((n) => n.id === selected) ?? top
  const dataState = snapshot ? (snapshot.sample ? 'sample' : (snapshot.sources.find((s) => s.id === 'markets')?.state ?? 'live')) : error ? 'off' : 'loading'
  return (
    <section className="relative overflow-hidden border-b border-line" id="hero">
      <div className="grid-bg absolute inset-0 opacity-60" aria-hidden />
      <div className="scan-sweep" aria-hidden />
      <div className="relative mx-auto grid max-w-7xl gap-8 px-4 pb-10 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-10 lg:pt-16">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[0.62rem] tracking-[0.2em] text-mute" data-reveal>
            <span className="tag tag-ph">
              <Led /> SYSTEM ONLINE
            </span>
            <span className="tag">v1.0 · SOLANA</span>
            <span className="tag" suppressHydrationWarning>
              {now ? formatClock(now) : '--:--:--'} UTC
            </span>
          </div>
          <h1 className="display mt-6 text-[clamp(2.6rem,7.2vw,5.6rem)] leading-[0.92] text-ink" data-reveal="wipe">
            <span className="block">MARKETS MOVE.</span>
            <span className="block text-ph glow">NARRATIVES LEAD.</span>
          </h1>
          <p className="mt-6 max-w-xl text-sm leading-relaxed text-dim sm:text-base" data-reveal data-delay="150">
            NAVREOS decodes emerging market narratives through AI-powered intelligence, quantitative analysis, and on-chain signals.
          </p>
          <div className="mt-8 flex flex-wrap gap-3" data-reveal data-delay="250">
            <Link href="/terminal" className="btn btn-solid" data-testid="hero-terminal">
              OPEN QUANT TERMINAL
            </Link>
            <Link href="/radar" className="btn" data-testid="hero-markets">
              EXPLORE MARKETS
            </Link>
          </div>
          <dl className="mt-10 grid grid-cols-2 gap-4 text-xs sm:grid-cols-4" data-reveal data-delay="350" data-testid="hero-status">
            <div>
              <dt className="label">narratives</dt>
              <dd className="num mt-1 text-lg text-ph">{snapshot ? snapshot.narratives.length : '—'}</dd>
            </div>
            <div>
              <dt className="label">assets tracked</dt>
              <dd className="num mt-1 text-lg text-ph">{snapshot ? snapshot.universe.assetCount : '—'}</dd>
            </div>
            <div>
              <dt className="label">perp markets</dt>
              <dd className="num mt-1 text-lg text-ph">{perps.markets.length || '—'}</dd>
            </div>
            <div>
              <dt className="label">solana slot</dt>
              <dd className="num mt-1 text-lg text-ph">{sol ? sol.slot.toLocaleString('en-US') : '—'}</dd>
            </div>
          </dl>
        </div>
        <div className="frame min-w-0" data-reveal data-delay="200" data-testid="hero-radar">
          <div className="frame-head">
            <b>RDR</b>
            <span>narrative radar · live scan</span>
            <span className="ml-auto flex items-center gap-2 normal-case tracking-normal">
              <SourceTag state={dataState} />
            </span>
          </div>
          <div className="relative aspect-square max-h-[460px] w-full">
            {snapshot ? (
              <RadarCanvas narratives={snapshot.narratives} correlation={snapshot.correlation} selected={picked?.id ?? null} onSelect={setSelected} className="h-full w-full" />
            ) : (
              <div className="flex h-full items-center justify-center">
                <span className="label cursor">{loading ? 'ACQUIRING SIGNALS' : (error ?? 'OFFLINE')}</span>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line p-3 text-[0.7rem] sm:grid-cols-4">
            <div className="col-span-2 min-w-0">
              <div className="label">{selected ? 'selected' : 'strongest'}</div>
              <div className="mt-0.5 truncate text-ink">
                {picked ? (
                  <Link href={`/radar/${picked.id}`} className="hover:text-ph">
                    {picked.name} <span className="num text-ph">{picked.score.toFixed(1)}</span> <span className="text-mute">{picked.classification}</span>
                  </Link>
                ) : (
                  '—'
                )}
              </div>
            </div>
            <div>
              <div className="label">24h</div>
              <div className={`num mt-0.5 ${toneOf(picked?.change24h)}`}>{formatPct(picked?.change24h)}</div>
            </div>
            <div>
              <div className="label">cap</div>
              <div className="num mt-0.5 text-ink">{picked ? formatCompact(picked.marketCap) : '—'}</div>
            </div>
            <div className="col-span-2 flex items-center gap-2 text-mute sm:col-span-4">
              <Led tone={toneForState(perps.streamStatus === 'open' ? 'live' : perps.state)} />
              <span>
                venue stream {perps.streamStatus} · data {snapshot ? `${formatAge(snapshot.dataAsOf, now || snapshot.generatedAt)} old` : '—'} · {snapshot?.sample ? 'SAMPLE DATASET' : 'scores recomputed each refresh'}
              </span>
            </div>
          </div>
        </div>
      </div>
      <Ticker />
    </section>
  )
}
