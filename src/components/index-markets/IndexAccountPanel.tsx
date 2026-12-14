'use client'

import clsx from 'clsx'
import Link from 'next/link'
import { useState } from 'react'

import { Tag } from '@/components/ui/Tag'
import { useIndexPaperTicker } from '@/hooks/use-index-paper-ticker'
import { equityOf, liquidationPrice, positionMmr, unrealizedPnl } from '@/lib/execution/paper'
import { formatPrice, formatRate, formatStamp, formatUsd } from '@/lib/format'
import { INDEX_BY_PERP } from '@/lib/index-markets/definitions'
import { positionRisk } from '@/lib/index-markets/risk'
import { useHydrated } from '@/stores/hydration'
import { useIndexPaper } from '@/stores/index-paper'

type Tab = 'positions' | 'orders' | 'history' | 'funding' | 'account'

const marketHref = (perpSymbol: string) => `/markets/${INDEX_BY_PERP[perpSymbol]?.id ?? ''}`
const pct = (x: number) => `${(x * 100).toFixed(1)}%`

/** The index paper account: positions with live risk figures, resting orders, fills, funding payments, balance sheet. */
export function IndexAccountPanel({ compact = false }: { compact?: boolean }) {
  const hydrated = useHydrated()
  const marks = useIndexPaperTicker()
  const account = useIndexPaper((s) => s.account)
  const close = useIndexPaper((s) => s.close)
  const cancel = useIndexPaper((s) => s.cancel)
  const deposit = useIndexPaper((s) => s.deposit)
  const reset = useIndexPaper((s) => s.reset)
  const log = useIndexPaper((s) => s.log)
  const [tab, setTab] = useState<Tab>('positions')
  const eq = equityOf(account, marks)
  const net = eq.equity - account.contributed
  const open = account.orders.filter((o) => o.status === 'open')
  return (
    <section id="account" className="frame" data-testid="index-account">
      <div className="frame-head">
        <b>ACC</b>
        <span>index paper account</span>
        <span className="ml-auto flex items-center gap-2 normal-case tracking-normal">
          <Tag tone="amber">PAPER · INDEX</Tag>
          <span className="num text-[0.66rem] text-ink" data-testid="index-equity">
            equity {hydrated ? formatUsd(eq.equity, 2) : '—'}
          </span>
          <span className={clsx('num text-[0.66rem]', net >= 0 ? 'text-ph' : 'text-red')}>
            {hydrated ? `${net >= 0 ? '+' : ''}${net.toFixed(2)} net` : ''}
          </span>
        </span>
      </div>
      <div className="flex flex-wrap gap-1 border-b border-line px-3 py-2">
        {(['positions', 'orders', 'history', 'funding', 'account'] as Tab[]).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={clsx('tag', tab === t && 'tag-ph')} aria-pressed={tab === t} data-testid={`index-acct-tab-${t}`}>
            {t}
            {t === 'positions' && account.positions.length > 0 && ` ${account.positions.length}`}
            {t === 'orders' && open.length > 0 && ` ${open.length}`}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto p-2 text-[0.68rem]">
        {!hydrated && <div className="label cursor p-3">reading account</div>}
        {hydrated && tab === 'positions' && (
          <table className="tbl w-full" data-testid="index-positions">
            <thead>
              <tr>
                <th className="text-left">market</th>
                <th className="text-left">side</th>
                <th className="r">size</th>
                <th className="r">entry</th>
                <th className="r">mark</th>
                <th className="r">uPnL</th>
                <th className="r">margin</th>
                <th className="r">margin ratio</th>
                <th className="r">liq est.</th>
                {!compact && <th className="r">funding paid</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {account.positions.length === 0 && (
                <tr>
                  <td colSpan={11} className="p-4 text-center text-mute whitespace-normal">
                    No open index position. Positions, fills and liquidations are decided by the paper engine on the index mark.
                  </td>
                </tr>
              )}
              {account.positions.map((p) => {
                const m = marks[p.symbol]
                const mark = m?.mark ?? p.entryPrice
                const risk = positionRisk({ side: p.side, size: p.size, entry: p.entryPrice, mark, leverage: p.leverage, margin: p.margin, mmr: positionMmr(p) })
                const u = m ? unrealizedPnl(p, mark) : 0
                return (
                  <tr key={p.id} data-testid={`index-position-${p.symbol}`}>
                    <td>
                      <Link href={marketHref(p.symbol)} className="text-ink hover:text-ph">
                        {p.symbol}
                      </Link>
                    </td>
                    <td className={p.side === 'long' ? 'text-ph' : 'text-red'}>
                      {p.side} {p.leverage}x
                    </td>
                    <td className="r num">{p.size}</td>
                    <td className="r num">{formatPrice(p.entryPrice)}</td>
                    <td className="r num">{m ? formatPrice(mark) : <span className="text-mute">no mark</span>}</td>
                    <td className={clsx('r num', u >= 0 ? 'text-ph' : 'text-red')}>
                      {u >= 0 ? '+' : ''}
                      {u.toFixed(2)} <span className="text-mute">({risk.unrealizedPct >= 0 ? '+' : ''}{risk.unrealizedPct.toFixed(1)}%)</span>
                    </td>
                    <td className="r num">{formatUsd(p.margin, 2)}</td>
                    <td className={clsx('r num', risk.marginRatio <= positionMmr(p) * 1.5 ? 'text-red' : risk.marginRatio <= positionMmr(p) * 3 ? 'text-amber' : 'text-ink')} title={`maintenance ${pct(positionMmr(p))}`}>
                      {pct(risk.marginRatio)}
                    </td>
                    <td className="r num text-red">{formatPrice(liquidationPrice(p.side, p.entryPrice, p.leverage, positionMmr(p)))}</td>
                    {!compact && <td className={clsx('r num', p.fundingPaid >= 0 ? 'text-ph2' : 'text-amber')}>{p.fundingPaid.toFixed(4)}</td>}
                    <td className="r">
                      <button type="button" onClick={() => close(p.symbol, marks)} className="btn btn-sm" disabled={!m} data-testid={`index-close-${p.symbol}`}>
                        close
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {hydrated && tab === 'orders' && (
          <table className="tbl w-full">
            <thead>
              <tr>
                <th className="text-left">market</th>
                <th className="text-left">type</th>
                <th className="r">size</th>
                <th className="r">price</th>
                <th className="text-left">status</th>
                <th className="text-left">at</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {account.orders.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-mute whitespace-normal">
                    No orders yet.
                  </td>
                </tr>
              )}
              {account.orders.slice(0, 40).map((o) => (
                <tr key={o.id}>
                  <td>{o.symbol}</td>
                  <td className={o.side === 'long' ? 'text-ph' : 'text-red'}>
                    {o.side} {o.type} {o.leverage}x{o.reduceOnly ? ' · reduce' : ''}
                  </td>
                  <td className="r num">{o.size}</td>
                  <td className="r num">{o.fillPrice !== null ? formatPrice(o.fillPrice) : o.price !== null ? formatPrice(o.price) : 'market'}</td>
                  <td className={o.status === 'filled' ? 'text-ph' : o.status === 'open' ? 'text-amber' : 'text-mute'}>
                    {o.status}
                    {o.note ? ` · ${o.note}` : ''}
                  </td>
                  <td className="text-mute">{formatStamp(o.createdAt)}</td>
                  <td className="r">
                    {o.status === 'open' && (
                      <button type="button" onClick={() => cancel(o.id)} className="btn btn-sm" data-testid={`index-cancel-${o.id}`}>
                        cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hydrated && tab === 'history' && (
          <table className="tbl w-full" data-testid="index-fills">
            <thead>
              <tr>
                <th className="text-left">at</th>
                <th className="text-left">market</th>
                <th className="text-left">kind</th>
                <th className="r">size</th>
                <th className="r">price</th>
                <th className="r">fee</th>
                <th className="r">realised</th>
              </tr>
            </thead>
            <tbody>
              {account.fills.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-mute whitespace-normal">
                    No fills yet.
                  </td>
                </tr>
              )}
              {account.fills.slice(0, 60).map((f) => (
                <tr key={f.id}>
                  <td className="text-mute">{formatStamp(f.at)}</td>
                  <td>{f.symbol}</td>
                  <td className={f.kind === 'liquidation' ? 'text-red' : f.side === 'long' ? 'text-ph' : 'text-amber'}>
                    {f.kind} {f.side}
                  </td>
                  <td className="r num">{f.size}</td>
                  <td className="r num">{formatPrice(f.price)}</td>
                  <td className="r num">{f.fee.toFixed(2)}</td>
                  <td className={clsx('r num', f.realizedPnl >= 0 ? 'text-ph' : 'text-red')}>{f.realizedPnl.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hydrated && tab === 'funding' && (
          <table className="tbl w-full">
            <thead>
              <tr>
                <th className="text-left">at</th>
                <th className="text-left">market</th>
                <th className="r">rate/h</th>
                <th className="r">amount</th>
              </tr>
            </thead>
            <tbody>
              {account.funding.length === 0 && (
                <tr>
                  <td colSpan={4} className="p-4 text-center text-mute whitespace-normal">
                    No funding settled yet; it settles every hour on open positions at the index funding rate.
                  </td>
                </tr>
              )}
              {account.funding.slice(0, 60).map((f) => (
                <tr key={f.id}>
                  <td className="text-mute">{formatStamp(f.at)}</td>
                  <td>
                    {f.symbol} {f.side}
                  </td>
                  <td className="r num">{formatRate(f.rate)}</td>
                  <td className={clsx('r num', f.amount >= 0 ? 'text-ph' : 'text-red')}>{f.amount.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hydrated && tab === 'account' && (
          <div className="grid gap-3 md:grid-cols-[1fr_1fr]">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-mute">free balance</dt>
              <dd className="num text-right text-ink">{formatUsd(account.balance, 2)}</dd>
              <dt className="text-mute">margin in positions</dt>
              <dd className="num text-right text-ink">{formatUsd(eq.marginUsed, 2)}</dd>
              <dt className="text-mute">unrealised</dt>
              <dd className={clsx('num text-right', eq.unrealized >= 0 ? 'text-ph' : 'text-red')}>{eq.unrealized.toFixed(2)}</dd>
              <dt className="text-mute">equity</dt>
              <dd className="num text-right text-ph">{formatUsd(eq.equity, 2)}</dd>
              <dt className="text-mute">contributed</dt>
              <dd className="num text-right text-ink">{formatUsd(account.contributed, 2)}</dd>
              <dt className="text-mute">net PnL</dt>
              <dd className={clsx('num text-right', net >= 0 ? 'text-ph' : 'text-red')}>{net.toFixed(2)}</dd>
            </dl>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1">
                <button type="button" onClick={() => deposit(1000)} className="btn btn-sm" data-testid="index-deposit">
                  +1,000 virtual
                </button>
                <button type="button" onClick={() => deposit(-1000)} className="btn btn-sm" disabled={account.balance < 1000}>
                  −1,000 virtual
                </button>
                <button type="button" onClick={reset} className="btn btn-sm btn-red ml-auto" data-testid="index-reset">
                  reset account
                </button>
              </div>
              <ul className="max-h-40 space-y-0.5 overflow-y-auto text-[0.62rem] text-mute">
                {log.slice(0, 30).map((l) => (
                  <li key={`${l.at}-${l.text}`}>
                    <span className="num">{formatStamp(l.at)}</span> {l.text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
