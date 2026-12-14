'use client'

import clsx from 'clsx'
import { ShieldAlert } from 'lucide-react'
import { useState } from 'react'

import { Tag } from '@/components/ui/Tag'
import { useIndexPaperTicker } from '@/hooks/use-index-paper-ticker'
import { nowMs } from '@/lib/clock'
import { liquidationPrice, placeOrder, specOf, type OrderRequest, type OrderType, type Side } from '@/lib/execution/paper'
import { formatPrice, formatRate, formatUsd } from '@/lib/format'
import { INDEX_ADAPTERS, type IndexAdapterId } from '@/lib/index-markets/adapters'
import { fundingPayment } from '@/lib/index-markets/funding'
import type { IndexMarketDetail } from '@/lib/index-markets/wire'
import { useHydrated } from '@/stores/hydration'
import { useIndexPaper } from '@/stores/index-paper'

const floorTo = (value: number, step: number) => (step > 0 ? Math.floor(value / step + 1e-9) * step : value)
const decimalsOf = (step: number) => Math.max(0, Math.min(8, Math.ceil(-Math.log10(step))))

/**
 * The index order ticket. Collateral first: the trader states how much virtual USDC to commit and the leverage;
 * the ticket derives the size in index units (rounded to the lot), the estimated entry, fee, liquidation and
 * margin ratio, runs the engine's own validation before the button, and places the order on the paper adapter.
 */
export function IndexTicket({ market }: { market: IndexMarketDetail }) {
  const hydrated = useHydrated()
  const marks = useIndexPaperTicker()
  const account = useIndexPaper((s) => s.account)
  const place = useIndexPaper((s) => s.place)
  const lastResult = useIndexPaper((s) => s.lastResult)
  const [adapter, setAdapter] = useState<IndexAdapterId>('paper')
  const [side, setSide] = useState<Side>('long')
  const [type, setType] = useState<OrderType>('market')
  const [collateralText, setCollateralText] = useState('')
  const [priceText, setPriceText] = useState('')
  const [leverage, setLeverage] = useState(3)
  const [reduceOnly, setReduceOnly] = useState(false)

  const spec = market.definition.perp
  const mark = marks[market.perpSymbol]
  const terms = specOf(mark)
  const lev = Math.max(1, Math.min(leverage, spec.maxLeverage))
  const collateral = Number(collateralText)
  const limit = Number(priceText)
  const price = mark?.mark ?? market.price ?? 0
  const entry = type === 'limit' ? (limit > 0 ? limit : price) : price * (1 + terms.slippage * (side === 'long' ? 1 : -1))
  const size = collateral > 0 && entry > 0 ? floorTo((collateral * lev) / entry, spec.lotSize) : 0
  const notional = size * entry
  const margin = notional / lev
  const fee = notional * (type === 'limit' ? spec.makerFee : spec.takerFee)
  const liq = size > 0 ? liquidationPrice(side, entry, lev, spec.maintenanceMargin) : null
  const liqDist = liq !== null && entry > 0 ? ((liq - entry) / entry) * 100 : null
  const fundingRate = market.funding?.rate ?? null
  const fundingEst = fundingRate !== null && notional > 0 ? fundingPayment(notional, fundingRate, side) : null
  const request: OrderRequest = { symbol: market.perpSymbol, side, type, size, price: type === 'limit' ? limit : null, leverage: lev, reduceOnly }
  const dry = size > 0 && mark ? placeOrder(account, request, marks, 0) : null
  const rejection = dry && !dry.ok ? dry.reason : size <= 0 && collateral > 0 ? 'Collateral too small for one lot at this leverage.' : null
  const position = account.positions.find((p) => p.symbol === market.perpSymbol)
  const sampleMode = market.freshness === 'sample'
  const halted = market.status === 'halted' || market.status === 'pending'
  const canSubmit = adapter === 'paper' && hydrated && !!mark && size > 0 && !rejection

  const fromPct = (pct: number) => {
    const free = account.balance * 0.98
    const value = Math.floor(free * pct * 100) / 100
    setCollateralText(value > 0 ? String(value) : '')
  }
  const submit = () => {
    if (!canSubmit) return
    if (place(request, marks)) setCollateralText('')
  }

  return (
    <div className="frame flex flex-col" data-testid="index-ticket" data-adapter={adapter}>
      <div className="frame-head">
        <b>ORD</b>
        <span>index order ticket</span>
        <span className="ml-auto flex items-center gap-1 normal-case tracking-normal">
          {(Object.keys(INDEX_ADAPTERS) as IndexAdapterId[]).map((id) => {
            const a = INDEX_ADAPTERS[id]
            return (
              <button key={id} type="button" onClick={() => setAdapter(id)} className={clsx('tag', adapter === id && (a.available ? 'tag-amber' : 'tag-red'))} aria-pressed={adapter === id} title={a.note} data-testid={`index-adapter-${id}`}>
                {a.available ? 'PAPER' : 'VENUE'}
              </button>
            )
          })}
        </span>
      </div>
      {adapter === 'venue' ? (
        <div className="space-y-2 p-3 text-[0.7rem] text-dim" data-testid="index-venue-unavailable">
          <div className="flex items-center gap-2 text-red">
            <ShieldAlert size={14} /> <span className="label text-red">no venue lists this basket</span>
          </div>
          <p>{INDEX_ADAPTERS.venue.note}</p>
          <p className="text-mute">An order on a real venue will be built from this ticket, shown as the exact transaction your wallet is asked to sign, and reported as executed only after the chain confirms it. Nothing is simulated as on-chain execution.</p>
          <button type="button" className="btn btn-sm" onClick={() => setAdapter('paper')}>
            back to paper
          </button>
        </div>
      ) : (
        <div className="space-y-3 p-3 text-[0.7rem]">
          <div className="grid grid-cols-2 gap-1">
            <button type="button" onClick={() => setSide('long')} className={clsx('btn', side === 'long' && 'btn-solid')} aria-pressed={side === 'long'} data-testid="index-side-long">
              long
            </button>
            <button type="button" onClick={() => setSide('short')} className={clsx('btn', side === 'short' && 'btn-red')} aria-pressed={side === 'short'} data-testid="index-side-short">
              short
            </button>
          </div>
          <div className="flex gap-1">
            {(['market', 'limit'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setType(t)} className={clsx('tag', type === t && 'tag-ph')} aria-pressed={type === t} data-testid={`index-type-${t}`}>
                {t}
              </button>
            ))}
            <label className="ml-auto flex items-center gap-1 text-mute">
              <input type="checkbox" checked={reduceOnly} onChange={(e) => setReduceOnly(e.target.checked)} className="accent-ph" /> reduce only
            </label>
          </div>
          <label className="block">
            <span className="label">collateral · virtual USDC</span>
            <input value={collateralText} onChange={(e) => setCollateralText(e.target.value)} inputMode="decimal" placeholder="0.00" className="mt-1 w-full" aria-label="Collateral in USDC" data-testid="index-collateral" />
          </label>
          <div className="flex gap-1">
            {[0.1, 0.25, 0.5, 1].map((p) => (
              <button key={p} type="button" onClick={() => fromPct(p)} className="tag hover:text-ph" disabled={!hydrated}>
                {Math.round(p * 100)}%
              </button>
            ))}
            <span className="ml-auto num text-mute">free {hydrated ? formatUsd(account.balance, 2) : '—'}</span>
          </div>
          <label className="block">
            <span className="label flex items-center justify-between">
              <span>leverage</span>
              <span className="num text-ink">{lev}x</span>
            </span>
            <input type="range" min={1} max={spec.maxLeverage} step={1} value={lev} onChange={(e) => setLeverage(Number(e.target.value))} className="mt-1 w-full accent-ph" aria-label="Leverage" data-testid="index-leverage" />
            <span className="flex justify-between text-[0.58rem] text-mute">
              <span>1x</span>
              <span>max {spec.maxLeverage}x · maintenance {(spec.maintenanceMargin * 100).toFixed(1)}%</span>
            </span>
          </label>
          {type === 'limit' && (
            <label className="block">
              <span className="label">limit price · index points</span>
              <input value={priceText} onChange={(e) => setPriceText(e.target.value)} inputMode="decimal" placeholder={price ? formatPrice(price) : '0.00'} className="mt-1 w-full" aria-label="Limit price" data-testid="index-limit" />
            </label>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line pt-2" data-testid="index-figures">
            <Row label="index mark">{price ? formatPrice(price) : '—'}</Row>
            <Row label="est. entry" testid="index-entry">
              {size > 0 ? formatPrice(entry) : '—'}
              {type === 'market' && size > 0 && <span className="text-mute"> · impact {(terms.slippage * 100).toFixed(2)}%</span>}
            </Row>
            <Row label="est. size" testid="index-size">
              {size > 0 ? `${size.toFixed(decimalsOf(spec.lotSize))} ${market.symbol}` : '—'}
            </Row>
            <Row label="notional">{notional > 0 ? formatUsd(notional, 2) : '—'}</Row>
            <Row label="margin">{margin > 0 ? formatUsd(margin, 2) : '—'}</Row>
            <Row label="fee">
              {fee > 0 ? formatUsd(fee, 2) : '—'} <span className="text-mute">({type === 'limit' ? `${(spec.makerFee * 100).toFixed(2)}% maker` : `${(spec.takerFee * 100).toFixed(2)}% taker`})</span>
            </Row>
            <Row label="est. liquidation" testid="index-liq" className={liq !== null ? 'text-red' : ''}>
              {liq !== null ? `${formatPrice(liq)} (${liqDist !== null ? `${liqDist >= 0 ? '+' : ''}${liqDist.toFixed(1)}%` : ''})` : '—'}
            </Row>
            <Row label="margin ratio at entry">{size > 0 ? `${((1 / lev) * 100).toFixed(1)}%` : '—'}</Row>
            <Row label="funding / h">
              {fundingRate !== null ? formatRate(fundingRate) : <span className="text-mute">no venue coverage</span>}
              {fundingEst !== null && <span className="text-mute"> · est. {fundingEst >= 0 ? '+' : ''}{fundingEst.toFixed(4)} USDC</span>}
            </Row>
            {position && (
              <Row label="open position">
                {position.side} {position.size.toFixed(decimalsOf(spec.lotSize))} @ {formatPrice(position.entryPrice)}
              </Row>
            )}
          </dl>
          {rejection && (
            <div className="border border-amber/50 bg-amber/5 p-2 text-amber" data-testid="index-rejection">
              {rejection}
            </div>
          )}
          {halted && !rejection && <div className="border border-red/50 bg-red/5 p-2 text-red">Market {market.status}: only reduce-only orders are accepted.</div>}
          {sampleMode && <div className="border border-amber/50 bg-amber/5 p-2 text-amber">DEVELOPMENT DATASET: this paper fill would use a recorded sample price, not a live market.</div>}
          <button type="button" onClick={submit} disabled={!canSubmit} className={clsx('btn w-full', side === 'long' ? 'btn-solid' : 'btn-red')} data-testid="index-submit">
            {side} {market.symbol} · paper
          </button>
          {lastResult && (
            <div className={clsx('text-[0.66rem]', lastResult.ok ? 'text-ph' : 'text-red')} data-testid="index-result">
              {lastResult.text}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1 text-[0.6rem] text-mute">
            <Tag tone="amber">PAPER</Tag>
            {INDEX_ADAPTERS.paper.note} The engine, not this screen, decides fills and liquidations: {hydrated ? `${account.positions.length} position${account.positions.length === 1 ? '' : 's'} open` : 'loading account'}.
          </div>
        </div>
      )}
    </div>
  )
}

function Row({ label, children, testid, className }: { label: string; children: React.ReactNode; testid?: string; className?: string }) {
  return (
    <>
      <dt className="text-mute">{label}</dt>
      <dd className={clsx('num text-right text-ink', className)} data-testid={testid}>
        {children}
      </dd>
    </>
  )
}

export const ticketClock = nowMs
