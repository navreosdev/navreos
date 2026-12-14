'use client'

import Link from 'next/link'

import { PriceFlash } from '@/components/index-markets/shared'
import { Change } from '@/components/ui/Change'
import { Meter } from '@/components/ui/Meter'
import { Sparkline } from '@/components/ui/Sparkline'
import { Tag } from '@/components/ui/Tag'
import { useIndexMarkets } from '@/hooks/use-index-markets'
import { formatRate, formatStamp } from '@/lib/format'

const PILLARS = [
  { code: 'BASKET', text: 'Each narrative is a published basket: constituents, weighting rule, caps, liquidity floor and schedule, versioned from a stated date.' },
  { code: 'INDEX', text: 'Value = Σ units × price, base 1,000. Every rebalance is recorded with its weights before and after, prices and arithmetic; history is never rewritten.' },
  { code: 'POSITION', text: 'One perpetual per basket, isolated margin, funding from the real venue rates of its constituents. Paper execution today; a venue adapter waits for a venue.' },
]

/** § 03: the index markets board on the landing, fed by the same engine as the terminal. */
export function IndexMarketsSection() {
  const { markets, engine, error, loading } = useIndexMarkets()
  const rows = [...markets].sort((a, b) => (b.narrativeScore ?? -1) - (a.narrativeScore ?? -1))
  return (
    <section id="indices" className="border-b border-line">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="label" data-reveal>
              § 03 · INDEX MARKETS
            </div>
            <h2 className="display mt-3 text-[clamp(2rem,5vw,3.6rem)] text-ink" data-reveal="wipe">
              ONE NARRATIVE. MULTIPLE ASSETS. <span className="text-ph">ONE POSITION.</span>
            </h2>
            <p className="mt-4 max-w-2xl text-sm text-dim" data-reveal>
              Trade the market behind the tokens. Fourteen narratives become fourteen basket perpetuals: a published index per narrative, a mark that moves with every constituent, funding read from the venue, risk decided by the engine.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[0.65rem] text-mute" data-reveal>
            {engine && <Tag tone={engine.mode === 'live' ? 'ph' : 'amber'}>{engine.mode === 'live' ? 'LIVE INDEX ENGINE' : 'SAMPLE DATA'}</Tag>}
            <span>{engine && engine.marketsAt > 0 ? `quotes ${formatStamp(engine.marketsAt)}` : ''}</span>
          </div>
        </div>
        <div className="mt-10 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="frame overflow-x-auto" data-reveal data-testid="landing-index-board">
            <div className="frame-head">
              <b>IDX</b>
              <span>basket perpetuals · index mark · 24h · funding · narrative strength</span>
            </div>
            {!engine && (
              <div className="flex min-h-40 items-center justify-center text-xs text-mute">
                <span className="cursor">{loading ? 'VALUING BASKETS' : (error ?? 'OFFLINE')}</span>
              </div>
            )}
            {engine && (
              <table className="tbl w-full text-[0.7rem]">
                <tbody>
                  {rows.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <Link href={`/markets/${m.id}`} className="text-ink hover:text-ph">
                          {m.name}
                          <span className="ml-2 num text-[0.6rem] text-mute">{m.perpSymbol}</span>
                        </Link>
                      </td>
                      <td className="r">
                        <PriceFlash value={m.price} className="text-ph" />
                      </td>
                      <td className="r">
                        <Change value={m.change24h} />
                      </td>
                      <td className="hidden sm:table-cell">
                        <Sparkline values={m.spark} width={80} height={16} />
                      </td>
                      <td className={`r num hidden md:table-cell ${m.funding && m.funding.rate > 0 ? 'text-amber' : 'text-ph2'}`}>{m.funding ? formatRate(m.funding.rate) : '—'}</td>
                      <td className="hidden lg:table-cell">
                        <span className="flex items-center gap-2">
                          <Meter value={m.narrativeScore} className="w-16" />
                          <span className="num text-ink">{m.narrativeScore !== null ? m.narrativeScore.toFixed(0) : '—'}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="flex flex-col gap-3">
            {PILLARS.map((p, i) => (
              <div key={p.code} className="frame flex flex-col gap-2 p-4" data-reveal data-delay={String(i * 90)}>
                <div className="flex items-center gap-3">
                  <span className="pipe-node flex h-8 w-8 items-center justify-center border border-ph2 num text-xs text-ph" style={{ animationDelay: `${i * 700}ms` }}>
                    0{i + 1}
                  </span>
                  <span className="display text-lg text-ink">{p.code}</span>
                </div>
                <p className="text-xs leading-relaxed text-dim">{p.text}</p>
              </div>
            ))}
            <div className="flex flex-wrap gap-2" data-reveal>
              <Link href="/markets" className="btn btn-solid" data-testid="landing-index-cta">
                open index markets
              </Link>
              <Link href="/methodology" className="btn">
                read the methodology
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
