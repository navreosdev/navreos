'use client'

import clsx from 'clsx'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

import { CandleChart } from '@/components/charts/CandleChart'
import { LineChart, type LineSpec } from '@/components/charts/LineChart'
import { CHART } from '@/components/charts/theme'
import { Change } from '@/components/ui/Change'
import { ErrorBox, Loading } from '@/components/ui/States'
import { SourceTag, Tag } from '@/components/ui/Tag'
import { useNow } from '@/hooks/use-clock'
import { useBook, useCandles, useTrades } from '@/hooks/use-market-feed'
import { usePerps } from '@/hooks/use-perps'
import { useSnapshot } from '@/hooks/use-snapshot'
import { marksOf } from '@/hooks/use-paper-ticker'
import { useWallet } from '@/hooks/use-wallet'
import { LIVE_AVAILABLE } from '@/lib/execution/adapter'
import { useLiveAccount } from '@/lib/execution/pacifica/account'
import { liquidationPrice } from '@/lib/execution/paper'
import { formatAge, formatClock, formatCompact, formatPrice, formatRate } from '@/lib/format'
import { KLINE_INTERVALS, type KlineInterval } from '@/lib/market-data/pacifica/types'
import { useExecution } from '@/stores/execution'
import { useHydrated } from '@/stores/hydration'
import { usePaper } from '@/stores/paper'
import { useSettings } from '@/stores/settings'

import { AccountPanel } from './AccountPanel'
import { BookPanel, TradesPanel } from './BookTrades'
import { MarketList } from './MarketList'
import { OrderTicket } from './OrderTicket'

/** The Perp Terminal: markets on the left, chart and tape in the centre, the ticket on the right, the account below. */
export function PerpTerminal() {
  const params = useSearchParams()
  const router = useRouter()
  const perps = usePerps()
  const { snapshot } = useSnapshot()
  const watchlist = useSettings((s) => s.watchlist)
  const toggleWatch = useSettings((s) => s.toggleWatch)
  const positions = usePaper((s) => s.account.positions)
  const hydrated = useHydrated()
  const mode = useExecution((s) => s.mode)
  const liveOn = LIVE_AVAILABLE && hydrated && mode === 'live'
  const wallet = useWallet()
  const live = useLiveAccount(liveOn && wallet.status === 'connected' ? wallet.address : null, liveOn)
  const now = useNow()
  const requested = params.get('m')
  const symbol = requested && perps.markets.some((m) => m.symbol === requested) ? requested : perps.markets.length ? (perps.markets.find((m) => m.symbol === 'SOL')?.symbol ?? (perps.markets[0]?.symbol as string)) : null
  const market = perps.markets.find((m) => m.symbol === symbol) ?? null
  const [interval, setInterval] = useState<KlineInterval>('15m')
  const { candles, error: candleError, loading: candlesLoading } = useCandles(symbol, interval, 240)
  const { book, error: bookError } = useBook(symbol)
  const trades = useTrades(symbol)
  const [funding, setFunding] = useState<{ symbol: string; rows: { at: number; rate: number }[] } | null>(null)

  useEffect(() => {
    if (!symbol) return
    const controller = new AbortController()
    fetch(`/api/perps/funding?symbol=${encodeURIComponent(symbol)}&limit=72`, { cache: 'no-store', signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { symbol: string; rows: { at: number; rate: number }[] } | null) => j && setFunding(j))
      .catch(() => {})
    return () => controller.abort()
  }, [symbol])

  const select = (s: string) => router.replace(`/perps?m=${encodeURIComponent(s)}`)
  const marks = useMemo(() => marksOf(perps.markets), [perps.markets])
  const categories = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const n of snapshot?.narratives ?? []) for (const a of n.assets) if (a.perp) (out[a.perp] ??= []).push(n.name)
    return out
  }, [snapshot])
  const categoryNames = useMemo(() => (snapshot?.narratives ?? []).map((n) => n.name), [snapshot])
  const fundingSeries = useMemo<LineSpec[]>(() => (funding && funding.symbol === symbol && funding.rows.length > 1 ? [{ id: 'funding', color: CHART.amber, points: funding.rows.map((r) => ({ time: Math.floor(r.at / 1000), value: r.rate * 100 })) }] : []), [funding, symbol])
  const position = positions.find((p) => p.symbol === symbol)
  const livePosition = liveOn ? (live.bundle?.positions.find((p) => p.symbol === symbol && Number(p.amount) > 0) ?? null) : null
  const lines = useMemo(() => {
    if (liveOn) {
      if (!livePosition) return []
      const entry = { price: Number(livePosition.entry_price), label: `entry ${livePosition.side === 'bid' ? 'long' : 'short'}`, color: CHART.ink }
      return livePosition.liquidation_price ? [entry, { price: Number(livePosition.liquidation_price), label: 'liq (venue)', color: CHART.red }] : [entry]
    }
    return position ? [{ price: position.entryPrice, label: `entry ${position.side}`, color: CHART.ink }, { price: liquidationPrice(position.side, position.entryPrice, position.leverage), label: 'liq est.', color: CHART.red }] : []
  }, [liveOn, livePosition, position])

  if (perps.state === 'loading' && perps.markets.length === 0) return <Loading label="CONNECTING TO VENUE" />
  if (perps.markets.length === 0) return <div className="p-4"><ErrorBox title="VENUE UNREACHABLE">{perps.note ?? 'Pacifica did not answer.'} The terminal needs the venue&apos;s market list to run.</ErrorBox></div>
  if (!market || !symbol) return null
  const stale = now > 0 && perps.lastTickAt > 0 && now - perps.lastTickAt > 30_000

  return (
    <div className="flex min-h-full flex-col gap-2 p-2" data-testid="perp-terminal">
      <div className="flex flex-wrap items-center gap-2 text-[0.65rem] text-mute">
        <span className="label">
          <span className="text-ph">05</span> · perp terminal
        </span>
        <SourceTag state={perps.state === 'loading' ? 'loading' : perps.state} label={perps.note ?? 'Pacifica market list'} />
        <span>
          stream <span className={clsx(perps.streamStatus === 'open' ? 'text-ph' : 'text-amber')}>{perps.streamStatus}</span>
          {perps.lastTickAt > 0 && now > 0 && <span suppressHydrationWarning> · tick {formatAge(perps.lastTickAt, now)} ago</span>}
          {stale && <span className="text-amber"> · marks may be stale</span>}
        </span>
        <span className="num ml-auto" suppressHydrationWarning>
          {now ? formatClock(now) : '--:--:--'} UTC
        </span>
      </div>
      <div className="lg:hidden">
        <select value={symbol} onChange={(e) => select(e.target.value)} aria-label="Market" className="w-full">
          {perps.markets.map((m) => (
            <option key={m.symbol} value={m.symbol}>
              {m.symbol} · {formatPrice(m.mark)}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2 lg:grid-cols-[13.5rem_minmax(0,1fr)_17rem]">
        <MarketList markets={perps.markets} selected={symbol} onSelect={select} watchlist={watchlist} onToggleWatch={toggleWatch} categories={categories} categoryNames={categoryNames} className="hidden max-h-[calc(100dvh-9rem)] lg:flex" />
        <div className="min-w-0 space-y-2">
          <div className="frame">
            <div className="frame-head">
              <b>{market.symbol}</b>
              <span>
                {market.base}-USDC perpetual · {market.maxLeverage}x max{market.isolatedOnly ? ' · isolated' : ''}
              </span>
              <span className="ml-auto flex items-center gap-1 normal-case tracking-normal">
                {(categories[market.symbol] ?? []).slice(0, 2).map((c) => (
                  <Link key={c} href={`/radar/${snapshot?.narratives.find((n) => n.name === c)?.id ?? ''}`} className="tag hover:text-ph">
                    {c}
                  </Link>
                ))}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-x-3 gap-y-2 p-3 text-[0.68rem] sm:grid-cols-6" data-testid="market-stats">
              <div>
                <div className="label">mark</div>
                <div className="num text-base text-ph">{formatPrice(market.mark)}</div>
              </div>
              <div>
                <div className="label">oracle</div>
                <div className="num text-ink">{formatPrice(market.oracle)}</div>
              </div>
              <div>
                <div className="label">24h</div>
                <Change value={market.change24h} className="text-sm" />
              </div>
              <div>
                <div className="label">funding / h</div>
                <div className={clsx('num', market.funding > 0 ? 'text-amber' : 'text-ph2')}>{formatRate(market.funding)}</div>
                <div className="text-[0.6rem] text-mute">next {market.nextFunding === null ? '—' : formatRate(market.nextFunding)}</div>
              </div>
              <div>
                <div className="label">open interest</div>
                <div className="num text-ink">{formatCompact(market.openInterestUsd)}</div>
              </div>
              <div>
                <div className="label">volume 24h</div>
                <div className="num text-ink">{formatCompact(market.volume24h)}</div>
              </div>
            </div>
          </div>
          <div className="frame">
            <div className="frame-head">
              <b>CHT</b>
              <span>candles</span>
              <span className="ml-auto flex gap-1 normal-case tracking-normal">
                {KLINE_INTERVALS.map((i) => (
                  <button key={i} type="button" onClick={() => setInterval(i)} className={clsx('tag', interval === i && 'tag-ph')} aria-pressed={interval === i} data-testid={`interval-${i}`}>
                    {i}
                  </button>
                ))}
              </span>
            </div>
            {candleError && <div className="p-3 text-[0.66rem] text-red">{candleError}</div>}
            {!candleError && candlesLoading && candles.length === 0 && <div className="label cursor p-3">reading candles</div>}
            <CandleChart candles={candles} tickSize={market.tickSize} height={340} lines={lines} />
          </div>
          <div className="grid gap-2 md:grid-cols-3">
            <BookPanel book={book} error={bookError} tickSize={market.tickSize} lotSize={market.lotSize} />
            <TradesPanel trades={trades} tickSize={market.tickSize} lotSize={market.lotSize} />
            <div className="frame">
              <div className="frame-head">
                <b>FND</b>
                <span>funding · hourly rate %</span>
              </div>
              {fundingSeries.length ? <LineChart series={fundingSeries} height={200} timeVisible precision={4} baseline={0} /> : <div className="label cursor p-3">reading funding</div>}
              <div className="px-2 pb-2 text-[0.6rem] text-mute">Positive: longs pay shorts. Last 72 hours from the venue.</div>
            </div>
          </div>
        </div>
        <OrderTicket market={market} marks={marks} book={book} narratives={categories[market.symbol] ?? []} />
      </div>
      <AccountPanel marks={marks} onSelect={select} />
      <div className="flex flex-wrap items-center gap-2 text-[0.6rem] text-mute" data-testid="risk-line">
        <Tag tone={liveOn ? 'red' : 'amber'}>{liveOn ? 'LIVE RISK' : 'RISK'}</Tag>
        {liveOn
          ? 'LIVE mode: an order your wallet signs is a real order on Pacifica and its position can lose all of its margin. Account figures, positions and history are the venue’s own, read by address. Nothing is sent without the wallet’s approval of the exact message.'
          : 'Perpetual futures are leveraged instruments; a position can lose all of its margin. Marks, funding, books and trades are the venue’s public data. Paper fills are a simulation of that market, not a guarantee of execution.'}
      </div>
    </div>
  )
}
