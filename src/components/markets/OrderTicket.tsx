'use client'

import clsx from 'clsx'
import { AlertTriangle, ShieldAlert } from 'lucide-react'
import { useState } from 'react'

import { VENUES } from '@/config/site'
import { Tag } from '@/components/ui/Tag'
import { useWallet } from '@/hooks/use-wallet'
import { ADAPTERS, LIVE_AVAILABLE, newClientOrderId, type ExecutionMode } from '@/lib/execution/adapter'
import { useLiveAccount } from '@/lib/execution/pacifica/account'
import { fmtStep, planLive, walkBook, type LiveContext } from '@/lib/execution/pacifica/plan'
import { PACIFICA_MAINTENANCE_SHARE, PACIFICA_MIN_DEPOSIT_USDC } from '@/lib/execution/pacifica/types'
import { liquidationPrice, PAPER, placeOrder, type Marks, type OrderRequest, type OrderType, type Side } from '@/lib/execution/paper'
import { nowMs } from '@/lib/clock'
import { formatPrice, formatUsd } from '@/lib/format'
import type { BookLevel } from '@/lib/market-data/pacifica/client'
import type { PerpMarket } from '@/lib/market-data/types'
import { useExecution } from '@/stores/execution'
import { useHydrated } from '@/stores/hydration'
import { usePaper } from '@/stores/paper'

import { LiveReview, useLiveSubmit } from './LiveReview'

interface Props {
  market: PerpMarket
  marks: Marks
  book: { bids: BookLevel[]; asks: BookLevel[] } | null
  narratives: string[]
}

export { walkBook }

const roundTo = (value: number, step: number) => (step > 0 ? Math.floor(value / step + 1e-9) * step : value)

/** The order ticket: adapter (paper or live), side, type, size, leverage, price, and the figures that matter before the button. */
export function OrderTicket({ market, marks, book, narratives }: Props) {
  const hydrated = useHydrated()
  const mode = useExecution((s) => s.mode)
  const setMode = useExecution((s) => s.setMode)
  const slippagePct = useExecution((s) => s.slippagePct)
  const setSlippagePct = useExecution((s) => s.setSlippagePct)
  const liveOn = LIVE_AVAILABLE && hydrated && mode === 'live'
  const adapter = ADAPTERS[liveOn ? 'live' : 'paper']
  return (
    <div className="frame flex flex-col" data-testid="order-ticket" data-mode={liveOn ? 'live' : 'paper'}>
      <div className="frame-head">
        <b>ORD</b>
        <span>order ticket</span>
        <span className="ml-auto flex items-center gap-1 normal-case tracking-normal">
          {LIVE_AVAILABLE && hydrated ? (
            (['paper', 'live'] as ExecutionMode[]).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} className={clsx('tag', mode === m && (m === 'live' ? 'tag-red' : 'tag-amber'))} aria-pressed={mode === m} data-testid={`mode-${m}`}>
                {m === 'live' ? 'LIVE' : 'PAPER'}
              </button>
            ))
          ) : (
            <Tag tone="amber">{adapter.label}</Tag>
          )}
        </span>
      </div>
      {liveOn ? <LiveTicket market={market} book={book} narratives={narratives} slippagePct={slippagePct} setSlippagePct={setSlippagePct} /> : <PaperTicket market={market} marks={marks} book={book} narratives={narratives} hydrated={hydrated} />}
    </div>
  )
}

/* ------------------------------------------------------------------ shared pieces */
function SideType({ side, setSide, type, setType, reduceOnly, setReduceOnly }: { side: Side; setSide: (s: Side) => void; type: OrderType; setType: (t: OrderType) => void; reduceOnly: boolean; setReduceOnly: (v: boolean) => void }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-1">
        <button type="button" onClick={() => setSide('long')} className={clsx('btn', side === 'long' ? 'btn-solid' : '')} aria-pressed={side === 'long'} data-testid="side-long">
          long
        </button>
        <button type="button" onClick={() => setSide('short')} className={clsx('btn', side === 'short' ? 'btn-red' : '')} aria-pressed={side === 'short'} data-testid="side-short">
          short
        </button>
      </div>
      <div className="flex gap-1">
        {(['market', 'limit'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setType(t)} className={clsx('tag', type === t && 'tag-ph')} aria-pressed={type === t} data-testid={`type-${t}`}>
            {t}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1 text-mute">
          <input type="checkbox" checked={reduceOnly} onChange={(e) => setReduceOnly(e.target.checked)} className="accent-ph" /> reduce only
        </label>
      </div>
    </>
  )
}

function Row({ label, children, testid, className }: { label: string; children: React.ReactNode; testid?: string; className?: string }) {
  return (
    <>
      <dt className="text-mute">{label}</dt>
      <dd className={clsx('text-right text-ink', className)} data-testid={testid}>
        {children}
      </dd>
    </>
  )
}

/* ------------------------------------------------------------------ paper */
function PaperTicket({ market, marks, book, narratives, hydrated }: Props & { hydrated: boolean }) {
  const account = usePaper((s) => s.account)
  const place = usePaper((s) => s.place)
  const lastResult = usePaper((s) => s.lastResult)
  const [side, setSide] = useState<Side>('long')
  const [type, setType] = useState<OrderType>('market')
  const [sizeText, setSizeText] = useState('')
  const [priceText, setPriceText] = useState('')
  const [leverage, setLeverage] = useState(5)
  const [reduceOnly, setReduceOnly] = useState(false)

  const maxLev = Math.min(PAPER.maxLeverage, market.maxLeverage)
  const lev = Math.min(leverage, maxLev)
  const size = Number(sizeText)
  const limit = Number(priceText)
  const mark = market.mark
  const walked = size > 0 && book ? walkBook(side === 'long' ? book.asks : book.bids, size) : null
  const entry = type === 'limit' ? (limit > 0 ? limit : mark) : (walked ?? mark * (1 + PAPER.defaultSlippage * (side === 'long' ? 1 : -1)))
  const notional = size > 0 ? size * entry : 0
  const margin = lev > 0 ? notional / lev : 0
  const fee = notional * (type === 'limit' ? PAPER.makerFee : PAPER.takerFee)
  const liq = size > 0 ? liquidationPrice(side, entry, lev) : null
  const liqDist = liq !== null ? ((liq - entry) / entry) * 100 : null
  const request: OrderRequest = { symbol: market.symbol, side, type, size, price: type === 'limit' ? limit : null, leverage: lev, reduceOnly, fillPrice: walked }
  // a dry run of the engine's own validation, so the reason shows before the button (the clock value does not matter for it)
  const dry = size > 0 ? placeOrder(account, request, marks, 0) : null
  const rejection = dry && !dry.ok ? dry.reason : null
  const position = account.positions.find((p) => p.symbol === market.symbol)

  const sizeFromPct = (pct: number) => {
    const free = account.balance * 0.98
    const qty = roundTo((free * lev * pct) / (entry || mark), market.lotSize)
    setSizeText(qty > 0 ? fmtStep(qty, market.lotSize) : '')
  }
  return (
    <div className="space-y-3 p-3 text-[0.7rem]">
      <SideType side={side} setSide={setSide} type={type} setType={setType} reduceOnly={reduceOnly} setReduceOnly={setReduceOnly} />
      {type === 'limit' && (
        <label className="block text-dim">
          limit price <span className="text-mute">(tick {market.tickSize})</span>
          <input value={priceText} onChange={(e) => setPriceText(e.target.value)} onFocus={() => !priceText && setPriceText(fmtStep(mark, market.tickSize))} inputMode="decimal" placeholder={formatPrice(mark)} className="mt-1 w-full" data-testid="price-input" />
        </label>
      )}
      <label className="block text-dim">
        size <span className="text-mute">({market.base}, lot {market.lotSize})</span>
        <input value={sizeText} onChange={(e) => setSizeText(e.target.value)} inputMode="decimal" placeholder="0.00" className="mt-1 w-full" data-testid="size-input" />
      </label>
      <div className="flex gap-1">
        {[0.1, 0.25, 0.5, 1].map((p) => (
          <button key={p} type="button" onClick={() => sizeFromPct(p)} className="tag flex-1 justify-center" disabled={!hydrated}>
            {Math.round(p * 100)}%
          </button>
        ))}
      </div>
      <label className="block text-dim">
        leverage <span className="num text-ph">{lev}x</span> <span className="text-mute">(max {maxLev}x{market.isolatedOnly ? ', isolated only' : ''})</span>
        <input type="range" min={1} max={maxLev} value={lev} onChange={(e) => setLeverage(Number(e.target.value))} className="mt-1 w-full" aria-label="Leverage" data-testid="leverage" />
      </label>
      <dl className="num grid grid-cols-2 gap-x-3 gap-y-1 border-t border-line pt-2 text-[0.66rem]" data-testid="ticket-figures">
        <Row label="entry">
          {size > 0 ? formatPrice(entry) : '—'} <span className="text-mute">{type === 'market' ? (walked ? 'book' : 'mark±slip') : 'limit'}</span>
        </Row>
        <Row label="notional">{formatUsd(notional, 2)}</Row>
        <Row label="margin">{formatUsd(margin, 2)}</Row>
        <Row label="fee" className="text-dim">
          {formatUsd(fee, 2)}
        </Row>
        <Row label="est. liquidation" testid="liq-price" className={liqDist !== null && Math.abs(liqDist) < 5 ? 'text-red' : 'text-amber'}>
          {liq !== null ? `${formatPrice(liq)} (${liqDist !== null ? `${liqDist.toFixed(1)}%` : ''})` : '—'}
        </Row>
        <Row label="free balance">{hydrated ? formatUsd(account.balance, 2) : '…'}</Row>
        {position && (
          <Row label="open position" className={position.side === 'long' ? 'up' : 'down'}>
            {position.side} {position.size} @ {formatPrice(position.entryPrice)}
          </Row>
        )}
      </dl>
      {rejection && (
        <div className="flex items-start gap-2 text-amber" role="status" data-testid="ticket-rejection">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" /> <span>{rejection}</span>
        </div>
      )}
      <button type="button" onClick={() => size > 0 && place(request, marks)} disabled={!hydrated || !(size > 0) || !!rejection} className={clsx('btn w-full', side === 'long' ? 'btn-solid' : 'btn-red')} data-testid="submit-paper">
        paper {side} {market.symbol}
      </button>
      {lastResult && (
        <div className={clsx('text-[0.66rem]', lastResult.ok ? 'text-ph' : 'text-red')} role="status" data-testid="ticket-result">
          {lastResult.text}
        </div>
      )}
      <Footnote lev={lev} maintenancePct={PAPER.maintenanceMargin * 100} narratives={narratives} live={false} />
    </div>
  )
}

/* ------------------------------------------------------------------ live */
function LiveTicket({ market, book, narratives, slippagePct, setSlippagePct }: { market: PerpMarket; book: Props['book']; narratives: string[]; slippagePct: number; setSlippagePct: (p: number) => void }) {
  const wallet = useWallet()
  const address = wallet.status === 'connected' ? wallet.address : null
  const live = useLiveAccount(address, true)
  const submit = useLiveSubmit()
  const [side, setSide] = useState<Side>('long')
  const [type, setType] = useState<OrderType>('market')
  const [sizeText, setSizeText] = useState('')
  const [priceText, setPriceText] = useState('')
  const [reduceOnly, setReduceOnly] = useState(false)
  const [leverageText, setLeverageText] = useState('')

  const bundle = live.bundle
  const account = bundle?.account ?? null
  const setting = bundle?.settings[market.symbol]
  const leverage = setting?.leverage ?? market.maxLeverage
  const isolated = setting?.isolated ?? false
  const size = Number(sizeText)
  const limit = Number(priceText)
  const mark = market.mark
  const walked = size > 0 && book ? walkBook(side === 'long' ? book.asks : book.bids, size) : null
  const entry = type === 'limit' ? (limit > 0 ? limit : mark) : (walked ?? mark)
  const notional = size > 0 ? size * entry : 0
  const margin = notional / leverage
  const feeRate = account ? Number(type === 'limit' ? account.maker_fee : account.taker_fee) : 0
  const fee = notional * feeRate
  const mmr = PACIFICA_MAINTENANCE_SHARE / market.maxLeverage
  const liq = size > 0 ? liquidationPrice(side, entry, leverage, mmr) : null
  const liqDist = liq !== null ? ((liq - entry) / entry) * 100 : null
  const available = account ? Number(account.available_to_spend) : 0
  const position = bundle?.positions.find((p) => p.symbol === market.symbol && Number(p.amount) > 0) ?? null

  const context = (): LiveContext | null => (account && bundle ? { market, account, positions: bundle.positions, orders: bundle.orders, leverage, isolated, book, now: nowMs(), clientOrderId: newClientOrderId() } : null)
  const action = { type: 'order' as const, side, kind: type, size, price: type === 'limit' ? limit : null, slippagePct, reduceOnly }
  const ctx = context()
  const dry = ctx && size > 0 ? planLive({ ...ctx, now: 1 }, action) : null
  const rejection = dry && !dry.ok ? dry.reason : null
  const sizeFromPct = (pct: number) => {
    const qty = roundTo((available * 0.98 * leverage * pct) / (entry || mark), market.lotSize)
    setSizeText(qty > 0 ? fmtStep(qty, market.lotSize) : '')
  }
  const review = () => {
    const c = context()
    if (!c || !(size > 0)) return
    const planned = planLive(c, action)
    if (planned.ok) submit.open(planned.plan)
  }
  const reviewLeverage = () => {
    const c = context()
    const next = Number(leverageText)
    if (!c || !next) return
    const planned = planLive(c, { type: 'leverage', leverage: next })
    if (planned.ok) submit.open(planned.plan)
  }
  const ready = !!address && wallet.canSignMessage && live.status === 'live'

  return (
    <div className="space-y-3 p-3 text-[0.7rem]" data-testid="live-ticket">
      {!address && (
        <div className="border border-amber/50 bg-amber/5 p-2 text-[0.66rem] text-amber" role="status" data-testid="live-need-wallet">
          Connect a Solana wallet to trade live. The ticket then shows the Pacifica account of that address.
        </div>
      )}
      {address && live.status === 'missing' && (
        <div className="border border-amber/50 bg-amber/5 p-2 text-[0.66rem] text-amber" role="status" data-testid="live-unregistered">
          This wallet has no Pacifica account yet. A first deposit of at least {PACIFICA_MIN_DEPOSIT_USDC} USDC on{' '}
          <a href={VENUES.pacifica.url} target="_blank" rel="noreferrer" className="underline">
            app.pacifica.fi
          </a>{' '}
          registers it; orders are refused before that.
        </div>
      )}
      {address && live.status === 'error' && (
        <div className="border border-red/50 bg-red/5 p-2 text-[0.66rem] text-red" role="alert">
          {live.error}
        </div>
      )}
      <SideType side={side} setSide={setSide} type={type} setType={setType} reduceOnly={reduceOnly} setReduceOnly={setReduceOnly} />
      {type === 'limit' && (
        <label className="block text-dim">
          limit price <span className="text-mute">(tick {market.tickSize})</span>
          <input value={priceText} onChange={(e) => setPriceText(e.target.value)} onFocus={() => !priceText && setPriceText(fmtStep(mark, market.tickSize))} inputMode="decimal" placeholder={formatPrice(mark)} className="mt-1 w-full" data-testid="price-input" />
        </label>
      )}
      <label className="block text-dim">
        size <span className="text-mute">({market.base}, lot {market.lotSize}, min {formatUsd(market.minNotional, 0)} notional)</span>
        <input value={sizeText} onChange={(e) => setSizeText(e.target.value)} inputMode="decimal" placeholder="0.00" className="mt-1 w-full" data-testid="size-input" />
      </label>
      <div className="flex gap-1">
        {[0.1, 0.25, 0.5, 1].map((p) => (
          <button key={p} type="button" onClick={() => sizeFromPct(p)} className="tag flex-1 justify-center" disabled={!account}>
            {Math.round(p * 100)}%
          </button>
        ))}
      </div>
      {type === 'market' && (
        <label className="flex items-center justify-between gap-2 text-dim">
          <span>
            slippage limit <span className="text-mute">(market orders)</span>
          </span>
          <select value={slippagePct} onChange={(e) => setSlippagePct(Number(e.target.value))} data-testid="slippage-select">
            {[0.1, 0.25, 0.5, 1, 2].map((p) => (
              <option key={p} value={p}>
                {p.toFixed(2)}%
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-dim">
        <span>
          leverage setting <span className="num text-ph">{leverage}x</span> <span className="text-mute">· {isolated ? 'isolated' : 'cross'} · max {market.maxLeverage}x</span>
        </span>
        <span className="flex items-center gap-1">
          <input value={leverageText} onChange={(e) => setLeverageText(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder={String(leverage)} className="w-12 text-right" aria-label="New leverage" data-testid="leverage-input" />
          <button type="button" className="btn btn-sm" onClick={reviewLeverage} disabled={!ready || !leverageText} data-testid="leverage-apply">
            set
          </button>
        </span>
      </div>
      <dl className="num grid grid-cols-2 gap-x-3 gap-y-1 border-t border-line pt-2 text-[0.66rem]" data-testid="ticket-figures">
        <Row label="entry">
          {size > 0 ? formatPrice(entry) : '—'} <span className="text-mute">{type === 'market' ? (walked ? 'book' : 'mark') : 'limit'}</span>
        </Row>
        <Row label="notional">{formatUsd(notional, 2)}</Row>
        <Row label="margin">{formatUsd(margin, 2)}</Row>
        <Row label={`fee (${(feeRate * 100).toFixed(3)}%)`} className="text-dim">
          {formatUsd(fee, 4)}
        </Row>
        <Row label="est. liquidation" testid="liq-price" className={liqDist !== null && Math.abs(liqDist) < 5 ? 'text-red' : 'text-amber'}>
          {liq !== null ? `${formatPrice(liq)} (${liqDist !== null ? `${liqDist.toFixed(1)}%` : ''})` : '—'}
        </Row>
        <Row label="available to spend" testid="live-available">
          {account ? formatUsd(available, 2) : live.status === 'loading' ? '…' : '—'}
        </Row>
        {account && <Row label="account equity">{formatUsd(Number(account.account_equity), 2)}</Row>}
        {position && (
          <Row label="open position" className={position.side === 'bid' ? 'up' : 'down'}>
            {position.side === 'bid' ? 'long' : 'short'} {position.amount} @ {formatPrice(Number(position.entry_price))}
          </Row>
        )}
      </dl>
      {rejection && (
        <div className="flex items-start gap-2 text-amber" role="status" data-testid="ticket-rejection">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" /> <span>{rejection}</span>
        </div>
      )}
      <button type="button" onClick={review} disabled={!ready || !(size > 0) || !!rejection} className={clsx('btn w-full', side === 'long' ? 'btn-solid' : 'btn-red')} data-testid="submit-live">
        {!address ? 'connect a wallet to trade' : !wallet.canSignMessage ? 'wallet cannot sign messages' : live.status === 'missing' ? 'wallet not registered on pacifica' : live.status === 'loading' ? 'reading account' : `review ${side} ${market.symbol}`}
      </button>
      {submit.result && (
        <div className={clsx('text-[0.66rem]', submit.result.ok ? 'text-ph' : 'text-red')} role="status" data-testid="ticket-result">
          {submit.result.text}
        </div>
      )}
      <Footnote lev={leverage} maintenancePct={mmr * 100} narratives={narratives} live />
      <LiveReview submit={submit} address={address} />
    </div>
  )
}

function Footnote({ lev, maintenancePct, narratives, live }: { lev: number; maintenancePct: number; narratives: string[]; live: boolean }) {
  return (
    <div className="flex items-start gap-2 border-t border-line pt-2 text-[0.62rem] leading-relaxed text-mute">
      <ShieldAlert size={12} className="mt-0.5 shrink-0 text-amber" />
      <span>
        {live ? 'Live orders are real and go to Pacifica after your wallet signs the exact text shown in the review. ' : 'Paper account: virtual USDC, nothing is sent to a venue. '}
        Leverage multiplies losses as well as gains; at {lev}x a {(100 / lev).toFixed(1)}% adverse move exhausts the margin. The liquidation estimate assumes isolated margin and maintenance {maintenancePct.toFixed(2)}% of notional, and ignores funding.
        {live ? ' Pacifica reports the real liquidation price once a position is open.' : ' Funding is paid hourly at the venue rate.'}
        {narratives.length > 0 && <> This market belongs to {narratives.join(', ')}.</>}
      </span>
    </div>
  )
}
