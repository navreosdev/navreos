'use client'

import { Fragment } from 'react'
import clsx from 'clsx'
import Link from 'next/link'

import { LineChart } from '@/components/charts/LineChart'
import { CHART } from '@/components/charts/theme'
import { Change } from '@/components/ui/Change'
import { Meter } from '@/components/ui/Meter'
import { Stat } from '@/components/ui/States'
import { ClassTag, Tag } from '@/components/ui/Tag'
import { formatAge, formatCompact, formatPct, formatPrice, formatRate, formatStamp, formatUsd } from '@/lib/format'
import { scheduleLabel } from '@/lib/index-markets/engine'
import { WEIGHTING_LABELS } from '@/lib/index-markets/types'
import type { IndexMarketDetail } from '@/lib/index-markets/wire'

const pct = (w: number, digits = 1) => `${(w * 100).toFixed(digits)}%`
const SOURCE_LABEL = { pacifica: 'PACIFICA', coingecko: 'COINGECKO', carried: 'CARRIED', sample: 'SAMPLE' } as const

/** The basket: every constituent with its target and drifted weight, price source and venue market. */
export function CompositionPanel({ market, now }: { market: IndexMarketDetail; now: number }) {
  const m = market.definition.methodology
  return (
    <section className="frame" data-testid="index-composition">
      <div className="frame-head">
        <b>CMP</b>
        <span>composition · {WEIGHTING_LABELS[m.weighting].toLowerCase()}</span>
        <span className="ml-auto hidden normal-case tracking-normal text-[0.6rem] text-mute lg:inline">
          v{m.version} · {market.eligibleCount}/{market.assetCount} eligible · min {pct(m.minWeight, 0)} · max {pct(m.maxWeight, 0)} · floor {formatCompact(m.minLiquidityUsd, 0)} USD
        </span>
      </div>
      <div className="overflow-x-auto p-2">
        <table className="tbl w-full whitespace-nowrap text-[0.68rem]">
          <thead>
            <tr>
              <th className="text-left">asset</th>
              <th className="r">target</th>
              <th className="text-left">weight now</th>
              <th className="r">price</th>
              <th className="text-left">source</th>
              <th className="r">24h</th>
              <th className="r">vol 24h</th>
              <th className="r">cap</th>
              <th className="text-left">venue perp</th>
            </tr>
          </thead>
          <tbody>
            {market.composition.map((c) => (
              <tr key={c.id} className={clsx(c.targetWeight === 0 && 'opacity-60')} data-testid={`index-constituent-${c.id}`}>
                <td>
                  <span className="text-ink">{c.symbol}</span> <span className="hidden text-mute lg:inline">{c.name}</span>
                </td>
                <td className="r num">{c.targetWeight > 0 ? pct(c.targetWeight) : <span className="text-mute">out</span>}</td>
                <td className="min-w-32">
                  {c.weight > 0 && (
                    <span className="flex items-center gap-2">
                      <Meter value={c.weight * 100 * 2.5} tone="ph" className="w-20" label={`${c.symbol} weight`} />
                      <span className="num">{pct(c.weight, 2)}</span>
                    </span>
                  )}
                </td>
                <td className="r num">{c.price !== null ? formatPrice(c.price) : <span className="text-red">none</span>}</td>
                <td>
                  {c.source ? (
                    <>
                    <span className={clsx('tag', c.source === 'pacifica' ? 'tag-ph' : c.source === 'coingecko' && !c.stale ? '' : c.source === 'carried' ? 'tag-red' : 'tag-amber')} title={c.priceAt ? `read ${formatStamp(c.priceAt)}${now > 0 ? ` · ${formatAge(c.priceAt, now)}` : ''}` : undefined}>
                      {SOURCE_LABEL[c.source]}
                      {c.source === 'coingecko' && c.aged ? ' · aged' : c.stale && c.source !== 'carried' && c.source !== 'sample' ? ' · stale' : ''}
                    </span>
                    {c.priceAt && now > 0 ? <span className="ml-1 text-mute">{formatAge(c.priceAt, now)}</span> : null}
                    </>
                  ) : (
                    <span className="tag tag-red">NO PRICE</span>
                  )}
                </td>
                <td className="r">
                  <Change value={c.change24h} />
                </td>
                <td className="r num">{formatCompact(c.volume24h)}</td>
                <td className="r num">{formatCompact(c.marketCap)}</td>
                <td>
                  {c.perp ? (
                    <Link href={`/perps?m=${c.perp}`} className="tag tag-ph hover:bg-ph/20">
                      {c.perp}
                    </Link>
                  ) : (
                    <span className="text-mute">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {market.excluded.length > 0 && (
          <p className="mt-2 text-[0.62rem] text-amber">
            Excluded at the last rebalance: {market.excluded.map((e) => `${e.id} (${e.reason})`).join('; ')}.
          </p>
        )}
        <p className="mt-2 text-[0.62rem] text-mute">
          Weight now = units × price ÷ index value: the basket drifts with prices between rebalances exactly like a held portfolio. Target = the weight set at the last rebalance under the published rule. {m.note}
        </p>
      </div>
    </section>
  )
}

/** Rebalancing: what is scheduled, what was executed, and the arithmetic of each change. */
export function RebalancePanel({ market, now }: { market: IndexMarketDetail; now: number }) {
  const m = market.definition.methodology
  const next = market.nextRebalance
  const due = next.dueAt
  return (
    <section className="frame" data-testid="index-rebalances">
      <div className="frame-head">
        <b>RBL</b>
        <span>rebalancing · {scheduleLabel[m.rebalance.schedule]}</span>
        <span className="ml-auto normal-case tracking-normal text-[0.6rem] text-mute">{market.rebalanceCount} recorded</span>
      </div>
      <div className="space-y-3 p-3 text-[0.68rem]">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="next scheduled" value={due ? <span className={clsx(due <= now && now > 0 ? 'text-amber' : 'text-ink')}>{due <= now && now > 0 ? 'due · executes on the next tick' : now > 0 ? `in ${formatAge(now, due)}` : '—'}</span> : '—'} sub={due ? formatStamp(due) : next.reason} />
          <Stat label="threshold rule" value={m.rebalance.thresholdPct !== null ? `${m.rebalance.thresholdPct} pp` : 'none'} sub={next.thresholdDrift ? `largest drift now ${next.thresholdDrift.pp.toFixed(1)} pp${next.thresholdDrift.id ? ` (${next.thresholdDrift.id})` : ''}` : 'scheduled rebalances only'} />
          <Stat label="last composition" value={market.current ? formatStamp(market.current.effectiveAt) : '—'} sub={market.current ? `${market.current.kind} · ${market.current.reason}` : 'pending'} />
        </div>
        <ul className="divide-y divide-line">
          {market.rebalances.length === 0 && <li className="p-3 text-center text-mute">No rebalance recorded yet.</li>}
          {market.rebalances.map((e) => {
            const late = e.dueAt !== null ? e.at - e.dueAt : 0
            return (
              <li key={e.id} className="py-2" data-testid="index-rebalance">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                    <span className={clsx('led', e.kind === 'backfill' ? 'led-amber' : '')} aria-hidden />
                    <span className="num text-ink">{formatStamp(e.at)}</span>
                    <Tag tone={e.kind === 'backfill' ? 'amber' : e.kind === 'manual' ? 'red' : 'ph'}>{e.kind === 'backfill' ? 'RECONSTRUCTED' : e.kind.toUpperCase()}</Tag>
                    <span className="text-dim">{e.reason}</span>
                    <span className="num ml-auto text-mute">index {formatPrice(e.indexValue)}</span>
                    {e.dueAt !== null && late > 3_600_000 && <span className="text-amber">scheduled {formatStamp(e.dueAt)}, executed {formatAge(e.dueAt, e.at)} late</span>}
                  </summary>
                  <div className="mt-2 grid gap-2 pl-4 text-[0.64rem] md:grid-cols-2">
                    <div>
                      <div className="label">weights before → after</div>
                      <ul className="mt-1 space-y-0.5">
                        {Object.keys({ ...e.before, ...e.after }).map((id) => (
                          <li key={id} className="flex justify-between gap-2">
                            <span className="truncate text-dim">{id}</span>
                            <span className="num">
                              {e.before[id] !== undefined ? pct(e.before[id] as number) : '—'} → <span className={clsx((e.after[id] ?? 0) > (e.before[id] ?? 0) ? 'text-ph' : 'text-amber')}>{e.after[id] !== undefined ? pct(e.after[id] as number) : 'out'}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="label">calculation</div>
                      <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-dim">
                        {e.details.map((d, i) => (
                          <li key={i} className="break-words">
                            {d}
                          </li>
                        ))}
                      </ol>
                      {e.excluded.length > 0 && <p className="mt-1 text-amber">excluded: {e.excluded.map((x) => `${x.id} (${x.reason})`).join('; ')}</p>}
                    </div>
                  </div>
                </details>
              </li>
            )
          })}
        </ul>
        <p className="text-[0.62rem] text-mute">
          A composition, once recorded, is replayed and never recomputed: history does not move when today&apos;s data changes. Scheduled rebalances carry the time they were due and the time they executed; a threshold rebalance fires when any weight drifts past the published limit, at most once an hour.
        </p>
      </div>
    </section>
  )
}

/** Funding: the current reading, its coverage, its venue legs and the stored history. */
export function FundingPanel({ market, now, positionSide, positionNotional }: { market: IndexMarketDetail; now: number; positionSide?: 'long' | 'short'; positionNotional?: number }) {
  const f = market.funding
  const series = market.fundingHistory.length > 1 ? [{ id: 'funding', color: CHART.amber, points: market.fundingHistory.map((r) => ({ time: Math.floor(r.at / 1000), value: r.rate * 100 })) }] : []
  const est = f && positionSide && positionNotional ? positionNotional * f.rate * (positionSide === 'long' ? -1 : 1) : null
  return (
    <section className="frame" data-testid="index-funding">
      <div className="frame-head">
        <b>FND</b>
        <span>funding · every {market.definition.perp.fundingIntervalHours}h · cap {formatRate(market.definition.perp.fundingCapPerInterval, 2)}</span>
        <span className="ml-auto normal-case tracking-normal text-[0.6rem] text-mute">{market.fundingSummary.readings} readings stored</span>
      </div>
      <div className="space-y-3 p-3 text-[0.68rem]">
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="current / h" value={f ? <span className={f.rate > 0 ? 'text-amber' : 'text-ph2'}>{formatRate(f.rate)}</span> : '—'} sub={f ? (f.rate > 0 ? 'longs pay shorts' : f.rate < 0 ? 'shorts pay longs' : 'flat') + (f.capped ? ' · capped' : '') : 'no constituent has a venue market'} />
          <Stat label="coverage" value={f ? pct(f.coverage, 0) : '—'} sub="share of index weight with a venue rate" />
          <Stat label="next settlement" value={f && now > 0 ? `in ${formatAge(now, f.nextAt)}` : '—'} sub={f ? formatStamp(f.nextAt) : ''} />
          <Stat label="mean · annualised" value={market.fundingSummary.meanHourly !== null ? formatRate(market.fundingSummary.meanHourly) : '—'} sub={market.fundingSummary.annualisedPct !== null ? `${formatPct(market.fundingSummary.annualisedPct, 1)} a year over the stored readings` : 'no readings yet'} />
        </div>
        {est !== null && (
          <p className="text-dim">
            Your {positionSide} position would {est >= 0 ? 'receive' : 'pay'} about <span className={clsx('num', est >= 0 ? 'text-ph' : 'text-amber')}>{Math.abs(est).toFixed(4)} USDC</span> at the next settlement, at the current rate.
          </p>
        )}
        {series.length ? <LineChart series={series} height={160} timeVisible precision={4} baseline={0} /> : <div className="label cursor p-2">{market.freshness === 'sample' ? 'no funding in the development dataset' : 'readings accrue hourly while the engine runs'}</div>}
        {f && f.legs.length > 0 && (
          <table className="tbl w-full text-[0.64rem]">
            <thead>
              <tr>
                <th className="text-left">leg</th>
                <th className="r">weight</th>
                <th className="r">venue rate / h</th>
                <th className="r">contribution</th>
              </tr>
            </thead>
            <tbody>
              {f.legs.map((l) => (
                <tr key={l.id}>
                  <td>
                    <Link href={`/perps?m=${l.symbol}`} className="text-ink hover:text-ph">
                      {l.symbol}
                    </Link>
                  </td>
                  <td className="r num">{pct(l.weight)}</td>
                  <td className={clsx('r num', l.rate > 0 ? 'text-amber' : 'text-ph2')}>{formatRate(l.rate)}</td>
                  <td className="r num">{formatRate(l.weight * l.rate, 5)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-[0.62rem] text-mute">
          Index funding = Σ weight × venue hourly funding over the constituents with a Pacifica perpetual (their published rates); constituents without a venue market contribute nothing and the coverage says how much weight that leaves out. This paper market has no order book, so it measures no premium of its own and invents no rate.
        </p>
      </div>
    </section>
  )
}

/** Index statistics, narrative strength and the contract terms. */
export function StatsPanel({ market }: { market: IndexMarketDetail }) {
  const s = market.stats
  const p = market.definition.perp
  return (
    <section className="frame" data-testid="index-stats">
      <div className="frame-head">
        <b>STS</b>
        <span>statistics · risk · contract</span>
      </div>
      <div className="space-y-4 p-3 text-[0.68rem]">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="24h" value={<Change value={s.return24h} />} />
          <Stat label="7d" value={<Change value={s.return7d} />} />
          <Stat label="30d" value={<Change value={s.return30d} />} />
          <Stat label="since inception" value={<Change value={s.returnInception} />} sub={s.inceptionAt ? `${formatStamp(s.inceptionAt)} · ${s.daysLive}d` : 'pending'} />
          <Stat label="volatility 30d" value={s.volatility30d !== null ? `${s.volatility30d.toFixed(0)}%` : '—'} sub="annualised, daily closes" />
          <Stat label="max drawdown" value={s.drawdownInception !== null ? <span className="text-red">{s.drawdownInception.toFixed(1)}%</span> : '—'} sub="since inception" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="concentration (HHI)" value={s.hhi.toFixed(3)} sub={`effective ${s.effectiveN.toFixed(1)} assets`} />
          <Stat label="largest weight" value={s.largest ? pct(s.largest.weight) : '—'} sub={s.largest?.id ?? ''} />
          <div>
            <div className="label">narrative strength</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="num text-lg text-ph">{market.narrativeScore !== null ? market.narrativeScore.toFixed(0) : '—'}</span>
              {market.classification && <ClassTag value={market.classification} />}
              <Link href={`/radar/${market.narrativeId}`} className="text-[0.62rem] text-mute hover:text-ph">
                radar →
              </Link>
            </div>
            <Meter value={market.narrativeScore} className="mt-1 w-full" />
          </div>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.64rem] sm:grid-cols-[auto_1fr_auto_1fr] xl:grid-cols-[auto_1fr_auto_1fr_auto_1fr]" data-testid="index-contract">
          {(
            [
              ['contract', p.symbol],
              ['max leverage', `${p.maxLeverage}x`],
              ['maintenance margin', pct(p.maintenanceMargin)],
              ['tick · lot', `${p.tickSize} · ${p.lotSize}`],
              ['order notional', `${formatUsd(p.minNotional, 0)} – ${formatCompact(p.maxOrderNotional, 0)}`],
              ['max position', formatCompact(p.maxPositionNotional, 0)],
              ['fees', `${(p.takerFee * 100).toFixed(2)}% taker · ${(p.makerFee * 100).toFixed(2)}% maker`],
              ['funding', `every ${p.fundingIntervalHours}h · cap ${formatRate(p.fundingCapPerInterval, 2)}`],
              ['margin', 'isolated'],
            ] as const
          ).map(([k, v]) => (
            <Fragment key={k}>
              <dt className="text-mute">{k}</dt>
              <dd className="num min-w-0 truncate">{v}</dd>
            </Fragment>
          ))}
        </dl>
        <p className="text-[0.62rem] text-mute">Statistics are computed from the index closes the engine recorded or reconstructed; they describe the index, not a prediction. The liquidation estimate shown in the ticket is the paper engine&apos;s rule; a venue would report its own.</p>
      </div>
    </section>
  )
}

/** The basket as venue legs: what a venue adapter would route, and what a trader can replicate by hand today. */
export function ReplicationPanel({ market }: { market: IndexMarketDetail }) {
  const covered = market.replication.reduce((s, l) => s + l.weight, 0)
  return (
    <section className="frame" data-testid="index-replication">
      <div className="frame-head">
        <b>REP</b>
        <span>replication sheet · venue legs</span>
        <span className="ml-auto normal-case tracking-normal text-[0.6rem] text-mute">{pct(covered, 0)} of weight has a Pacifica market</span>
      </div>
      <div className="overflow-x-auto p-3 text-[0.68rem]">
        {market.replication.length === 0 ? (
          <p className="text-mute">No constituent of this basket has a venue perpetual; the index can only be traded on the paper adapter.</p>
        ) : (
          <table className="tbl w-full whitespace-nowrap">
            <thead>
              <tr>
                <th className="text-left">leg</th>
                <th className="r">weight</th>
                <th className="r">per 1,000 USDC</th>
                <th className="r">venue mark</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {market.replication.map((l) => (
                <tr key={l.id}>
                  <td className="text-ink">{l.symbol}</td>
                  <td className="r num">{pct(l.weight)}</td>
                  <td className="r num">{formatUsd(l.weight * 1000, 2)}</td>
                  <td className="r num">{l.mark !== null ? formatPrice(l.mark) : '—'}</td>
                  <td className="r">
                    <Link href={`/perps?m=${l.venueSymbol}`} className="tag tag-ph hover:bg-ph/20">
                      {l.venueSymbol}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-[0.62rem] text-mute">A reference, not an order: the notional each venue leg would take for 1,000 USDC of basket exposure at the current weights. The remaining {pct(1 - covered, 0)} of weight has no venue market and cannot be replicated on-chain today.</p>
      </div>
    </section>
  )
}
