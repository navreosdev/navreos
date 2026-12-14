'use client'

import clsx from 'clsx'
import { RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { VENUES } from '@/config/site'
import { Change } from '@/components/ui/Change'
import { Stat } from '@/components/ui/States'
import { Tag } from '@/components/ui/Tag'
import { useWallet } from '@/hooks/use-wallet'
import { usePerps } from '@/hooks/use-perps'
import { LIVE_AVAILABLE, newClientOrderId } from '@/lib/execution/adapter'
import { refreshLiveAccount, useLiveAccount, useLiveHistory } from '@/lib/execution/pacifica/account'
import { planLive, type LiveContext } from '@/lib/execution/pacifica/plan'
import { PACIFICA_MIN_DEPOSIT_USDC, type AccountBundle, type RawFundingHistory, type RawTradeHistory } from '@/lib/execution/pacifica/types'
import { equityOf, liquidationPrice, PAPER, unrealizedPnl, type Marks } from '@/lib/execution/paper'
import { nowMs } from '@/lib/clock'
import { formatClock, formatPrice, formatRate, formatStamp, formatUsd } from '@/lib/format'
import type { PerpMarket } from '@/lib/market-data/types'
import { useExecution } from '@/stores/execution'
import { useHydrated } from '@/stores/hydration'
import { usePaper } from '@/stores/paper'

import { LiveReview, useLiveSubmit } from './LiveReview'

/** Positions, orders, history, funding and the balance sheet: the paper account, or the connected wallet's Pacifica account. */
export function AccountPanel({ marks, onSelect }: { marks: Marks; onSelect?: (symbol: string) => void }) {
  const hydrated = useHydrated()
  const mode = useExecution((s) => s.mode)
  const liveOn = LIVE_AVAILABLE && hydrated && mode === 'live'
  return liveOn ? <LiveAccount marks={marks} onSelect={onSelect} /> : <PaperAccount marks={marks} onSelect={onSelect} hydrated={hydrated} />
}

const words = (text: string) => text.replace(/_/g, ' ')

function Head({ tabs, tab, setTab, counts, right }: { tabs: readonly string[]; tab: string; setTab: (t: string) => void; counts: Record<string, number>; right: React.ReactNode }) {
  return (
    <div className="frame-head">
      <b>ACC</b>
      <span className="flex flex-wrap gap-1">
        {tabs.map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={clsx('px-1.5 uppercase hover:text-ph', tab === t ? 'text-ph' : 'text-mute')} aria-pressed={tab === t} data-testid={`acct-tab-${t}`}>
            {t}
            {counts[t] ? ` ${counts[t]}` : ''}
          </button>
        ))}
      </span>
      <span className="ml-auto flex items-center gap-2 normal-case tracking-normal">{right}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ paper */
const PAPER_TABS = ['positions', 'orders', 'history', 'funding', 'account'] as const

function PaperAccount({ marks, onSelect, hydrated }: { marks: Marks; onSelect?: (symbol: string) => void; hydrated: boolean }) {
  const account = usePaper((s) => s.account)
  const cancel = usePaper((s) => s.cancel)
  const close = usePaper((s) => s.close)
  const reset = usePaper((s) => s.reset)
  const deposit = usePaper((s) => s.deposit)
  const [tab, setTab] = useState<string>('positions')
  const eq = equityOf(account, marks)
  const open = account.orders.filter((o) => o.status === 'open')
  const net = eq.equity - account.contributed
  const fundingTotal = account.funding.reduce((s, f) => s + f.amount, 0)
  const feesTotal = account.fills.reduce((s, f) => s + f.fee, 0)
  const realized = account.fills.reduce((s, f) => s + f.realizedPnl, 0)
  return (
    <section id="account" className="frame window-in scroll-mt-14" data-testid="account-panel" data-mode="paper">
      <Head
        tabs={PAPER_TABS}
        tab={tab}
        setTab={setTab}
        counts={{ positions: account.positions.length, orders: open.length }}
        right={
          <>
            <Tag tone="amber">PAPER · VIRTUAL USDC</Tag>
            <span className="num text-[0.65rem] text-mute">
              equity <span className="text-ink">{hydrated ? formatUsd(eq.equity, 2) : '…'}</span> · uPnL <Change value={eq.unrealized} />
            </span>
          </>
        }
      />
      <div className="overflow-x-auto p-2 text-[0.68rem]">
        {!hydrated && <div className="label cursor">reading account</div>}
        {hydrated && tab === 'positions' && (
          <table className="tbl w-full">
            <thead>
              <tr>
                <th className="text-left">market</th>
                <th>side</th>
                <th className="r">size</th>
                <th className="r">entry</th>
                <th className="r">mark</th>
                <th className="r">liq. est.</th>
                <th className="r">margin</th>
                <th className="r">lev</th>
                <th className="r">uPnL</th>
                <th className="r">funding</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {account.positions.length === 0 && (
                <tr>
                  <td colSpan={11} className="text-mute">
                    No open positions. Orders fill at the venue&apos;s live mark; resting limits fill when the mark crosses them.
                  </td>
                </tr>
              )}
              {account.positions.map((p) => {
                const m = marks[p.symbol]
                const pnl = m ? unrealizedPnl(p, m.mark) : null
                const liq = liquidationPrice(p.side, p.entryPrice, p.leverage)
                return (
                  <tr key={p.id}>
                    <td>
                      <button type="button" onClick={() => onSelect?.(p.symbol)} className="text-ink hover:text-ph">
                        {p.symbol}
                      </button>
                    </td>
                    <td className={clsx('text-center uppercase', p.side === 'long' ? 'up' : 'down')}>{p.side}</td>
                    <td className="r num">{p.size}</td>
                    <td className="r num">{formatPrice(p.entryPrice)}</td>
                    <td className="r num text-ph">{m ? formatPrice(m.mark) : '—'}</td>
                    <td className="r num text-amber">{formatPrice(liq)}</td>
                    <td className="r num">{formatUsd(p.margin, 2)}</td>
                    <td className="r num">{p.leverage}x</td>
                    <td className="r">
                      <Change value={pnl === null ? null : (pnl / p.margin) * 100} /> <span className="num text-dim">{pnl === null ? '' : formatUsd(pnl, 2)}</span>
                    </td>
                    <td className="r num text-dim">{formatUsd(p.fundingPaid, 4)}</td>
                    <td className="r">
                      <button type="button" onClick={() => close(p.symbol, marks)} className="btn btn-sm btn-red" data-testid={`close-${p.symbol}`}>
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
                <th>side</th>
                <th>type</th>
                <th className="r">size</th>
                <th className="r">price</th>
                <th className="r">lev</th>
                <th className="text-left">placed</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {open.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-mute">
                    No resting orders.
                  </td>
                </tr>
              )}
              {open.map((o) => (
                <tr key={o.id}>
                  <td className="text-ink">{o.symbol}</td>
                  <td className={clsx('text-center uppercase', o.side === 'long' ? 'up' : 'down')}>{o.side}</td>
                  <td className="text-center text-dim">
                    {o.type}
                    {o.reduceOnly ? ' · ro' : ''}
                  </td>
                  <td className="r num">{o.size}</td>
                  <td className="r num">{o.price === null ? 'mkt' : formatPrice(o.price)}</td>
                  <td className="r num">{o.leverage}x</td>
                  <td className="num text-mute">{formatStamp(o.createdAt)}</td>
                  <td className="r">
                    <button type="button" onClick={() => cancel(o.id)} className="btn btn-sm">
                      cancel
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hydrated && tab === 'history' && (
          <table className="tbl w-full">
            <thead>
              <tr>
                <th className="text-left">time</th>
                <th className="text-left">market</th>
                <th>side</th>
                <th>kind</th>
                <th className="r">size</th>
                <th className="r">price</th>
                <th className="r">fee</th>
                <th className="r">realised</th>
              </tr>
            </thead>
            <tbody>
              {account.fills.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-mute">
                    No fills yet.
                  </td>
                </tr>
              )}
              {account.fills.slice(0, 60).map((f) => (
                <tr key={f.id}>
                  <td className="num text-mute">{formatStamp(f.at)}</td>
                  <td className="text-ink">{f.symbol}</td>
                  <td className={clsx('text-center uppercase', f.side === 'long' ? 'up' : 'down')}>{f.side}</td>
                  <td className={clsx('text-center', f.kind === 'liquidation' ? 'text-red' : 'text-dim')}>{f.kind}</td>
                  <td className="r num">{f.size}</td>
                  <td className="r num">{formatPrice(f.price)}</td>
                  <td className="r num text-dim">{formatUsd(f.fee, 2)}</td>
                  <td className="r">
                    <span className={clsx('num', f.realizedPnl > 0 ? 'up' : f.realizedPnl < 0 ? 'down' : 'text-mute')}>{formatUsd(f.realizedPnl, 2)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hydrated && tab === 'funding' && (
          <table className="tbl w-full">
            <thead>
              <tr>
                <th className="text-left">time</th>
                <th className="text-left">market</th>
                <th>side</th>
                <th className="r">rate/h</th>
                <th className="r">amount</th>
              </tr>
            </thead>
            <tbody>
              {account.funding.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-mute">
                    Funding settles once an hour on open positions at the venue&apos;s current hourly rate.
                  </td>
                </tr>
              )}
              {account.funding.slice(0, 60).map((f) => (
                <tr key={f.id}>
                  <td className="num text-mute">{formatStamp(f.at)}</td>
                  <td className="text-ink">{f.symbol}</td>
                  <td className={clsx('text-center uppercase', f.side === 'long' ? 'up' : 'down')}>{f.side}</td>
                  <td className="r num">{formatRate(f.rate)}</td>
                  <td className="r">
                    <span className={clsx('num', f.amount >= 0 ? 'up' : 'down')}>{formatUsd(f.amount, 4)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hydrated && tab === 'account' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              <Stat label="equity" value={formatUsd(eq.equity, 2)} tone="ph" />
              <Stat label="free balance" value={formatUsd(account.balance, 2)} />
              <Stat label="margin in use" value={formatUsd(eq.marginUsed, 2)} />
              <Stat label="unrealised" value={<Change value={eq.unrealized} digits={2} />} sub={formatUsd(eq.unrealized, 2)} />
              <Stat label="realised" value={formatUsd(realized, 2)} tone={realized >= 0 ? 'ph' : 'red'} />
              <Stat label="fees + funding" value={formatUsd(-feesTotal + fundingTotal, 2)} sub={`fees ${formatUsd(feesTotal, 2)}`} />
              <Stat label="net pnl" value={formatUsd(net, 2)} sub={`contributed ${formatUsd(account.contributed, 0)}`} tone={net >= 0 ? 'ph' : 'red'} />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <button type="button" className="btn btn-sm" onClick={() => deposit(1000)}>
                deposit 1,000 virtual
              </button>
              <button type="button" className="btn btn-sm btn-red" onClick={() => reset()} data-testid="paper-reset">
                reset paper account
              </button>
              <span className="text-[0.62rem] text-mute">
                Starting balance {PAPER.startingBalance.toLocaleString('en-US')} virtual USDC · taker {(PAPER.takerFee * 100).toFixed(2)}% · maker {(PAPER.makerFee * 100).toFixed(2)}% · default slippage {(PAPER.defaultSlippage * 100).toFixed(2)}% · maintenance {(PAPER.maintenanceMargin * 100).toFixed(1)}% · stored in this browser only.{' '}
                <Link href="/docs#execution" className="text-ph hover:underline">
                  execution docs
                </Link>
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ live (Pacifica) */
const LIVE_TABS = ['positions', 'orders', 'fills', 'funding', 'account'] as const

function LiveAccount({ marks, onSelect }: { marks: Marks; onSelect?: (symbol: string) => void }) {
  const wallet = useWallet()
  const address = wallet.status === 'connected' ? wallet.address : null
  const live = useLiveAccount(address, true)
  const { markets } = usePerps()
  const submit = useLiveSubmit()
  const [tab, setTab] = useState<string>('positions')
  const bundle = live.bundle
  const account = bundle?.account ?? null
  const marketOf = (symbol: string): PerpMarket | null => markets.find((m) => m.symbol === symbol) ?? null
  const contextFor = (symbol: string): LiveContext | null => {
    const market = marketOf(symbol)
    if (!market || !account || !bundle) return null
    const setting = bundle.settings[symbol]
    return { market, account, positions: bundle.positions, orders: bundle.orders, leverage: setting?.leverage ?? market.maxLeverage, isolated: setting?.isolated ?? false, book: null, now: nowMs(), clientOrderId: newClientOrderId() }
  }
  const act = (symbol: string, build: (ctx: LiveContext) => ReturnType<typeof planLive>) => {
    const ctx = contextFor(symbol)
    if (!ctx) return
    const planned = build(ctx)
    if (planned.ok) submit.open(planned.plan)
    else submit.reject(planned.reason)
  }
  let unrealized = 0
  for (const p of bundle?.positions ?? []) {
    const m = marks[p.symbol]
    if (m) unrealized += (m.mark - Number(p.entry_price)) * Number(p.amount) * (p.side === 'bid' ? 1 : -1)
  }
  return (
    <section id="account" className="frame window-in scroll-mt-14" data-testid="account-panel" data-mode="live" data-status={live.status}>
      <Head
        tabs={LIVE_TABS}
        tab={tab}
        setTab={setTab}
        counts={{ positions: bundle?.positions.length ?? 0, orders: bundle?.orders.length ?? 0 }}
        right={
          <>
            <Tag tone="red">LIVE · PACIFICA</Tag>
            {account && (
              <span className="num text-[0.65rem] text-mute" data-testid="live-equity">
                equity <span className="text-ink">{formatUsd(Number(account.account_equity), 2)}</span> · uPnL <span className="text-dim">{formatUsd(unrealized, 2)}</span> <Change value={Number(account.balance) > 0 ? (unrealized / Number(account.balance)) * 100 : null} /> <span className="text-mute">of balance</span>
              </span>
            )}
            <button type="button" className="text-mute hover:text-ph" onClick={() => void refreshLiveAccount()} aria-label="Refresh account" title={live.at ? `read ${formatClock(live.at)} UTC` : 'refresh'} data-testid="live-refresh">
              <RefreshCw size={12} className={live.status === 'loading' ? 'animate-spin' : ''} />
            </button>
          </>
        }
      />
      <div className="overflow-x-auto p-2 text-[0.68rem]">
        {!address && <div className="text-mute">Connect a wallet to see its Pacifica account. Positions, orders and history are the venue&apos;s own figures for that address.</div>}
        {address && live.status === 'loading' && !bundle && <div className="label cursor">reading pacifica account</div>}
        {address && live.status === 'error' && !bundle && (
          <div className="text-red" role="alert">
            {live.error}
          </div>
        )}
        {address && live.status === 'missing' && (
          <div className="text-amber" data-testid="live-unregistered-panel">
            Pacifica has no account for this wallet. A first deposit of at least {PACIFICA_MIN_DEPOSIT_USDC} USDC on{' '}
            <a href={VENUES.pacifica.url} target="_blank" rel="noreferrer" className="underline">
              app.pacifica.fi
            </a>{' '}
            registers it. Nothing can be read or ordered before that.
          </div>
        )}
        {account && bundle && tab === 'positions' && <LivePositions bundle={bundle} marks={marks} onSelect={onSelect} onClose={(symbol) => act(symbol, (ctx) => planLive(ctx, { type: 'close' }))} />}
        {account && bundle && tab === 'orders' && <LiveOrders bundle={bundle} onCancel={(symbol, orderId) => act(symbol, (ctx) => planLive(ctx, { type: 'cancel', orderId }))} />}
        {account && tab === 'fills' && <LiveFills address={address} />}
        {account && tab === 'funding' && <LiveFunding address={address} />}
        {account && bundle && tab === 'account' && <LiveBalance bundle={bundle} at={live.at} />}
        {submit.result && (
          <div className={clsx('mt-2 text-[0.66rem]', submit.result.ok ? 'text-ph' : 'text-red')} role="status" data-testid="live-panel-result">
            {submit.result.text}
          </div>
        )}
      </div>
      <LiveReview submit={submit} address={address} />
    </section>
  )
}

function LivePositions({ bundle, marks, onSelect, onClose }: { bundle: AccountBundle; marks: Marks; onSelect?: (symbol: string) => void; onClose: (symbol: string) => void }) {
  return (
    <table className="tbl w-full" data-testid="live-positions">
      <thead>
        <tr>
          <th className="text-left">market</th>
          <th>side</th>
          <th className="r">size</th>
          <th className="r">entry</th>
          <th className="r">mark</th>
          <th className="r">liq. (venue)</th>
          <th className="r">margin</th>
          <th className="r">lev</th>
          <th className="r">uPnL</th>
          <th className="r">funding</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {bundle.positions.length === 0 && (
          <tr>
            <td colSpan={11} className="text-mute">
              No open positions on Pacifica for this wallet.
            </td>
          </tr>
        )}
        {bundle.positions.map((p) => {
          const m = marks[p.symbol]
          const size = Number(p.amount)
          const entry = Number(p.entry_price)
          const pnl = m ? (m.mark - entry) * size * (p.side === 'bid' ? 1 : -1) : null
          const margin = p.margin ? Number(p.margin) : null
          const lev = bundle.settings[p.symbol]?.leverage ?? null
          return (
            <tr key={`${p.symbol}-${p.side}`}>
              <td>
                <button type="button" onClick={() => onSelect?.(p.symbol)} className="text-ink hover:text-ph">
                  {p.symbol}
                </button>
              </td>
              <td className={clsx('text-center uppercase', p.side === 'bid' ? 'up' : 'down')}>{p.side === 'bid' ? 'long' : 'short'}</td>
              <td className="r num">{p.amount}</td>
              <td className="r num">{formatPrice(entry)}</td>
              <td className="r num text-ph">{m ? formatPrice(m.mark) : '—'}</td>
              <td className="r num text-amber">{p.liquidation_price ? formatPrice(Number(p.liquidation_price)) : '—'}</td>
              <td className="r num">{margin === null ? '—' : formatUsd(margin, 2)}</td>
              <td className="r num">{lev ? `${lev}x` : '—'}{p.isolated ? ' iso' : ''}</td>
              <td className="r">
                <Change value={pnl !== null && margin ? (pnl / margin) * 100 : null} /> <span className="num text-dim">{pnl === null ? '' : formatUsd(pnl, 2)}</span>
              </td>
              <td className="r num text-dim">{p.funding ? formatUsd(Number(p.funding), 4) : '—'}</td>
              <td className="r">
                <button type="button" onClick={() => onClose(p.symbol)} className="btn btn-sm btn-red" data-testid={`live-close-${p.symbol}`}>
                  close
                </button>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function LiveOrders({ bundle, onCancel }: { bundle: AccountBundle; onCancel: (symbol: string, orderId: number) => void }) {
  return (
    <table className="tbl w-full" data-testid="live-orders">
      <thead>
        <tr>
          <th className="text-left">market</th>
          <th>side</th>
          <th>type</th>
          <th className="r">size</th>
          <th className="r">filled</th>
          <th className="r">price</th>
          <th className="text-left">placed</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {bundle.orders.length === 0 && (
          <tr>
            <td colSpan={8} className="text-mute">
              No open orders on Pacifica for this wallet.
            </td>
          </tr>
        )}
        {bundle.orders.map((o) => (
          <tr key={o.order_id}>
            <td className="text-ink">{o.symbol}</td>
            <td className={clsx('text-center uppercase', o.side === 'bid' ? 'up' : 'down')}>{o.side === 'bid' ? 'long' : 'short'}</td>
            <td className="text-center text-dim">
              {words(o.order_type)}
              {o.reduce_only ? ' · ro' : ''}
            </td>
            <td className="r num">{o.initial_amount}</td>
            <td className="r num">{o.filled_amount}</td>
            <td className="r num">{formatPrice(Number(o.price))}</td>
            <td className="num text-mute">{formatStamp(o.created_at)}</td>
            <td className="r">
              <button type="button" onClick={() => onCancel(o.symbol, o.order_id)} className="btn btn-sm" data-testid={`live-cancel-${o.order_id}`}>
                cancel
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function LiveFills({ address }: { address: string | null }) {
  const h = useLiveHistory<RawTradeHistory>(address, 'fills', true)
  return (
    <table className="tbl w-full" data-testid="live-fills">
      <thead>
        <tr>
          <th className="text-left">time</th>
          <th className="text-left">market</th>
          <th>action</th>
          <th>role</th>
          <th className="r">size</th>
          <th className="r">price</th>
          <th className="r">fee</th>
          <th className="r">pnl</th>
        </tr>
      </thead>
      <tbody>
        {h.status === 'loading' && h.rows.length === 0 && (
          <tr>
            <td colSpan={8} className="label cursor">
              reading fills
            </td>
          </tr>
        )}
        {h.status === 'error' && h.rows.length === 0 && (
          <tr>
            <td colSpan={8} className="text-red">
              {h.error}
            </td>
          </tr>
        )}
        {h.status === 'live' && h.rows.length === 0 && (
          <tr>
            <td colSpan={8} className="text-mute">
              No fills recorded for this wallet.
            </td>
          </tr>
        )}
        {h.rows.map((r) => (
          <tr key={r.history_id}>
            <td className="num text-mute">{formatStamp(r.created_at)}</td>
            <td className="text-ink">{r.symbol}</td>
            <td className={clsx('text-center', r.side.includes('long') ? 'up' : 'down')}>
              {words(r.side)}
              {r.cause && r.cause !== 'normal' ? ` (${words(r.cause)})` : ''}
            </td>
            <td className="text-center text-dim">{r.event_type === 'fulfill_maker' ? 'maker' : 'taker'}</td>
            <td className="r num">{r.amount}</td>
            <td className="r num">{formatPrice(Number(r.price))}</td>
            <td className="r num text-dim">{formatUsd(Number(r.fee), 4)}</td>
            <td className="r">{r.pnl ? <span className={clsx('num', Number(r.pnl) > 0 ? 'up' : Number(r.pnl) < 0 ? 'down' : 'text-mute')}>{formatUsd(Number(r.pnl), 2)}</span> : <span className="text-mute">—</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function LiveFunding({ address }: { address: string | null }) {
  const h = useLiveHistory<RawFundingHistory>(address, 'funding', true)
  return (
    <table className="tbl w-full" data-testid="live-funding">
      <thead>
        <tr>
          <th className="text-left">time</th>
          <th className="text-left">market</th>
          <th>side</th>
          <th className="r">size</th>
          <th className="r">rate</th>
          <th className="r">payout</th>
        </tr>
      </thead>
      <tbody>
        {h.status === 'loading' && h.rows.length === 0 && (
          <tr>
            <td colSpan={6} className="label cursor">
              reading funding
            </td>
          </tr>
        )}
        {h.status === 'error' && h.rows.length === 0 && (
          <tr>
            <td colSpan={6} className="text-red">
              {h.error}
            </td>
          </tr>
        )}
        {h.status === 'live' && h.rows.length === 0 && (
          <tr>
            <td colSpan={6} className="text-mute">
              No funding payments recorded for this wallet.
            </td>
          </tr>
        )}
        {h.rows.map((r) => (
          <tr key={r.history_id}>
            <td className="num text-mute">{formatStamp(r.created_at)}</td>
            <td className="text-ink">{r.symbol}</td>
            <td className={clsx('text-center uppercase', r.side === 'bid' || r.side === 'long' ? 'up' : 'down')}>{r.side === 'bid' ? 'long' : r.side === 'ask' ? 'short' : r.side}</td>
            <td className="r num">{r.amount}</td>
            <td className="r num">{formatRate(Number(r.rate))}</td>
            <td className="r">
              <span className={clsx('num', Number(r.payout) >= 0 ? 'up' : 'down')}>{formatUsd(Number(r.payout), 4)}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function LiveBalance({ bundle, at }: { bundle: AccountBundle; at: number }) {
  const a = bundle.account
  if (!a) return null
  return (
    <div className="space-y-3" data-testid="live-balance">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="equity" value={formatUsd(Number(a.account_equity), 2)} tone="ph" />
        <Stat label="balance" value={formatUsd(Number(a.balance), 2)} sub={Number(a.pending_balance) > 0 ? `pending ${formatUsd(Number(a.pending_balance), 2)}` : undefined} />
        <Stat label="available to spend" value={formatUsd(Number(a.available_to_spend), 2)} />
        <Stat label="available to withdraw" value={formatUsd(Number(a.available_to_withdraw), 2)} />
        <Stat label="margin in use" value={formatUsd(Number(a.total_margin_used), 2)} sub={`maintenance ${formatUsd(Number(a.cross_mmr), 2)}`} />
        <Stat label="fees" value={`${(Number(a.taker_fee) * 100).toFixed(3)}% / ${(Number(a.maker_fee) * 100).toFixed(3)}%`} sub={`taker / maker · level ${a.fee_level ?? 0}`} />
        <Stat label="open" value={`${bundle.positions.length} / ${bundle.orders.length}`} sub="positions / orders" />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[0.62rem] text-mute">
        <a href={VENUES.pacifica.url} target="_blank" rel="noreferrer" className="btn btn-sm">
          deposit / withdraw on pacifica
        </a>
        <span>
          Figures are Pacifica&apos;s own, read by address{at ? ` at ${formatClock(at)} UTC` : ''} and refreshed every 15 s. Deposits and withdrawals are made on {VENUES.pacifica.name} itself (minimum first deposit {PACIFICA_MIN_DEPOSIT_USDC} USDC; the venue charges its own withdrawal fee).{' '}
          <Link href="/docs#execution" className="text-ph hover:underline">
            execution docs
          </Link>
        </span>
      </div>
    </div>
  )
}

