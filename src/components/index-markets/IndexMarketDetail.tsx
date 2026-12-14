'use client'

import clsx from 'clsx'
import { Star } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'

import { CandleChart } from '@/components/charts/CandleChart'
import { CHART } from '@/components/charts/theme'
import { Change } from '@/components/ui/Change'
import { ErrorBox, Loading } from '@/components/ui/States'
import { ClassTag, Tag } from '@/components/ui/Tag'
import { useNow } from '@/hooks/use-clock'
import { useIndexCandles, useIndexMarket } from '@/hooks/use-index-markets'
import { liquidationPrice, positionMmr } from '@/lib/execution/paper'
import { formatAge, formatCompact, formatPrice, formatRate, formatStamp } from '@/lib/format'
import { CATEGORY_LABELS, indexDefinition } from '@/lib/index-markets/definitions'
import { INTERVALS, type Interval } from '@/lib/index-markets/types'
import { useHydrated } from '@/stores/hydration'
import { useIndexPaper } from '@/stores/index-paper'
import { useSettings } from '@/stores/settings'

import { IndexAccountPanel } from './IndexAccountPanel'
import { CompositionPanel, FundingPanel, RebalancePanel, ReplicationPanel, StatsPanel } from './IndexPanels'
import { IndexTicket } from './IndexTicket'
import { EngineLine, FreshnessTag, ModeBanner, PriceFlash } from './shared'

/** One index market: the mark and its day, the chart, the ticket, and every record behind the number. */
export function IndexMarketDetail({ id }: { id: string }) {
  const def = indexDefinition(id)
  const { market, engine, error, loading } = useIndexMarket(id)
  const [interval, setInterval] = useState<Interval>('1h')
  const candleState = useIndexCandles(id, interval)
  const now = useNow()
  const hydrated = useHydrated()
  const favorites = useSettings((s) => s.indexFavorites)
  const toggleFavorite = useSettings((s) => s.toggleIndexFavorite)
  const positions = useIndexPaper((s) => s.account.positions)
  const position = def ? positions.find((p) => p.symbol === def.perp.symbol) : undefined
  const lines = useMemo(() => (position ? [{ price: position.entryPrice, label: `entry ${position.side}`, color: CHART.ink }, { price: liquidationPrice(position.side, position.entryPrice, position.leverage, positionMmr(position)), label: 'liq est.', color: CHART.red }] : []), [position])
  const chartCandles = useMemo(() => candleState.candles.map((c) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: 0 })), [candleState.candles])

  if (!def)
    return (
      <div className="p-4">
        <ErrorBox title="UNKNOWN INDEX">
          No index market is called &ldquo;{id}&rdquo;.{' '}
          <Link href="/markets" className="text-ph hover:underline">
            Back to the explorer.
          </Link>
        </ErrorBox>
      </div>
    )
  if (error && !market) return <div className="p-4"><ErrorBox title="INDEX ENGINE UNREACHABLE">{error}</ErrorBox></div>
  if (loading || !market) return <Loading label={`VALUING ${def.name}`} />

  const starred = hydrated && favorites.includes(market.id)
  const stale = market.asOf !== null && now > 0 && now - market.asOf > 5 * 60_000
  return (
    <div className="flex min-h-full flex-col gap-2 p-2 sm:p-3" data-testid="index-detail" data-market={market.id} data-status={market.status}>
      <div className="flex flex-wrap items-center gap-2 text-[0.65rem] text-mute">
        <Link href="/markets" className="label hover:text-ph">
          <span className="text-ph">04</span> · index markets
        </Link>
        <span>/</span>
        <span className="label text-ink">{market.perpSymbol}</span>
        <FreshnessTag freshness={market.freshness} status={market.status} title={market.notes.join(' · ') || undefined} />
        {market.asOf !== null && now > 0 && (
          <span suppressHydrationWarning className={clsx(stale && 'text-amber')}>
            prices as of {formatAge(market.asOf, now)} ago
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
          <Link href={`/radar/${market.narrativeId}`} className="tag hover:text-ph">
            narrative radar
          </Link>
          <Link href={`/methodology#${market.id}`} className="tag hover:text-ph">
            methodology
          </Link>
        </span>
      </div>
      <ModeBanner engine={engine} freshness={market.freshness} />
      <div className="frame" data-testid="index-head">
        <div className="frame-head">
          <b>{market.symbol}</b>
          <span>
            {market.name} · {market.perpSymbol} · {CATEGORY_LABELS[market.category]} · {market.maxLeverage}x max · isolated
          </span>
          <span className="ml-auto flex items-center gap-2 normal-case tracking-normal">
            {market.classification && <ClassTag value={market.classification} />}
            <button type="button" onClick={() => toggleFavorite(market.id)} className={clsx('hover:text-ph', starred ? 'text-amber' : 'text-mute')} aria-label={starred ? 'Unstar index' : 'Star index'} aria-pressed={starred} data-testid="index-detail-star">
              <Star size={13} fill={starred ? 'currentColor' : 'none'} />
            </button>
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-3 p-3 text-[0.68rem] sm:grid-cols-4 xl:grid-cols-8" data-testid="index-stats-strip">
          <div className="col-span-2 sm:col-span-1 xl:col-span-2">
            <div className="label">index mark</div>
            <PriceFlash value={market.price} className="display text-3xl text-ph" />
            <div className="text-[0.6rem] text-mute">base 1,000 · {market.weighting} weights · v{market.version}</div>
          </div>
          <div>
            <div className="label">24h</div>
            <Change value={market.change24h} className="text-base" />
          </div>
          <div>
            <div className="label">24h high · low</div>
            <div className="num text-ink">{market.high24h !== null ? formatPrice(market.high24h) : '—'}</div>
            <div className="num text-dim">{market.low24h !== null ? formatPrice(market.low24h) : '—'}</div>
          </div>
          <div>
            <div className="label">basket vol 24h</div>
            <div className="num text-ink">{formatCompact(market.constituentVolume24h)}</div>
            <div className="text-[0.6rem] text-mute">constituents, weighted</div>
          </div>
          <div>
            <div className="label">funding / h</div>
            <div className={clsx('num', market.funding && market.funding.rate > 0 ? 'text-amber' : 'text-ph2')}>{market.funding ? formatRate(market.funding.rate) : '—'}</div>
            <div className="text-[0.6rem] text-mute">{market.funding && now > 0 ? `next in ${formatAge(now, market.funding.nextAt)} · ${Math.round(market.funding.coverage * 100)}% covered` : 'no venue coverage'}</div>
          </div>
          <div>
            <div className="label">venue OI</div>
            <div className="num text-ink">{market.venueOpenInterestUsd !== null ? formatCompact(market.venueOpenInterestUsd) : '—'}</div>
            <div className="text-[0.6rem] text-mute">{Math.round(market.venueCoverage * 100)}% of weight</div>
          </div>
          <div>
            <div className="label">narrative strength</div>
            <div className="num text-ink">{market.narrativeScore !== null ? market.narrativeScore.toFixed(0) : '—'}</div>
            <div className="text-[0.6rem] text-mute">
              {market.eligibleCount}/{market.assetCount} assets eligible
            </div>
          </div>
        </div>
        {market.notes.length > 0 && <div className="border-t border-line px-3 py-1.5 text-[0.62rem] text-amber">{market.notes.join(' · ')}</div>}
      </div>
      <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-2">
          <div className="frame">
            <div className="frame-head">
              <b>CHT</b>
              <span>index candles</span>
              <span className="ml-auto flex gap-1 normal-case tracking-normal">
                {INTERVALS.map((i) => (
                  <button key={i} type="button" onClick={() => setInterval(i)} className={clsx('tag', interval === i && 'tag-ph')} aria-pressed={interval === i} data-testid={`index-interval-${i}`}>
                    {i}
                  </button>
                ))}
              </span>
            </div>
            {candleState.error && <div className="p-3 text-[0.66rem] text-red">{candleState.error}</div>}
            {!candleState.error && candleState.loading && candleState.candles.length === 0 && <div className="label cursor p-3">reading candles</div>}
            <CandleChart candles={chartCandles} tickSize={def.perp.tickSize} height={360} lines={lines} showVolume={false} />
            <div className="flex flex-wrap gap-x-3 gap-y-1 px-3 pb-2 text-[0.6rem] text-mute" data-testid="index-candle-note">
              <span>{candleState.candles.length} candles</span>
              {candleState.engineFrom !== null && <span>engine-recorded from {formatStamp(candleState.engineFrom * 1000)}</span>}
              {candleState.derivedFrom && <span>before that: {candleState.derivedFrom}</span>}
              {candleState.note && <span>{candleState.note}</span>}
            </div>
          </div>
          <StatsPanel market={market} />
        </div>
        <IndexTicket market={market} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 xl:col-span-2">
          <CompositionPanel market={market} now={now} />
        </div>
        <div className="min-w-0">
          <RebalancePanel market={market} now={now} />
        </div>
        <div className="min-w-0">
          <FundingPanel market={market} now={now} positionSide={position?.side} positionNotional={position && market.price ? position.size * market.price : undefined} />
        </div>
        <div className="min-w-0 xl:col-span-2">
          <ReplicationPanel market={market} />
        </div>
      </div>
      <IndexAccountPanel />
      <div className="space-y-1">
        <EngineLine engine={engine} now={now} />
        <div className="flex flex-wrap items-center gap-2 text-[0.6rem] text-mute" data-testid="index-risk-line">
          <Tag tone="amber">RISK</Tag>
          Perpetual futures are leveraged instruments; a position can lose all of its margin. The index is a calculation over public prices under the published methodology; this market executes on the paper adapter, and no on-chain execution is simulated or claimed. {market.description}
        </div>
      </div>
    </div>
  )
}
