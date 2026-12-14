'use client'

import clsx from 'clsx'

import { formatClock } from '@/lib/format'
import type { BookLevel, Trade } from '@/lib/market-data/pacifica/client'

/** Decimal places implied by a tick or lot size (0.01 → 2), capped at 8. */
function decimalsOf(step: number): number {
  return Math.max(0, Math.min(8, Math.ceil(-Math.log10(step || 1))))
}

/** The visible book, twelve levels a side, cumulative depth as a bar behind each row. */
export function BookPanel({ book, error, tickSize, lotSize }: { book: { bids: BookLevel[]; asks: BookLevel[] } | null; error: string | null; tickSize: number; lotSize: number }) {
  const asks = book ? book.asks.slice(0, 9) : []
  const bids = book ? book.bids.slice(0, 9) : []
  const max = Math.max(1, ...asks.map((l) => l.total), ...bids.map((l) => l.total))
  const spread = asks[0] && bids[0] ? asks[0].price - bids[0].price : null
  const mid = asks[0] && bids[0] ? (asks[0].price + bids[0].price) / 2 : null
  const digits = decimalsOf(tickSize)
  const sizeDigits = decimalsOf(lotSize)
  return (
    <div className="frame flex min-h-0 flex-col" data-testid="book">
      <div className="frame-head">
        <b>BOK</b>
        <span>order book</span>
        <span className="ml-auto num normal-case tracking-normal text-mute">{spread !== null && mid ? `spread ${spread.toFixed(digits)} · ${((spread / mid) * 100).toFixed(3)}%` : ''}</span>
      </div>
      {error && <div className="p-3 text-[0.66rem] text-red">{error}</div>}
      {!book && !error && <div className="label cursor p-3">reading book</div>}
      {book && (
        <div className="num p-2 text-[0.64rem]" data-testid="book-levels">
          <div className="mb-1 grid grid-cols-[1fr_1fr_1fr] text-mute">
            <span>price</span>
            <span className="text-right">size</span>
            <span className="text-right">total</span>
          </div>
          {[...asks].reverse().map((l) => (
            <div key={`a${l.price}`} className="relative grid grid-cols-[1fr_1fr_1fr] py-px">
              <i className="absolute inset-y-0 right-0 bg-red/15" style={{ width: `${(l.total / max) * 100}%` }} aria-hidden />
              <span className="relative text-red">{l.price.toFixed(digits)}</span>
              <span className="relative text-right text-dim">{l.size.toFixed(sizeDigits)}</span>
              <span className="relative text-right text-mute">{l.total.toFixed(sizeDigits)}</span>
            </div>
          ))}
          <div className="my-1 flex items-center justify-between border-y border-line/60 py-1 text-[0.62rem]">
            <span className="text-mute">spread</span>
            <span className="text-ink">{spread !== null ? spread.toFixed(digits) : '—'}</span>
            <span className="text-mute">mid</span>
            <span className="text-ink">{mid !== null ? mid.toFixed(digits) : '—'}</span>
          </div>
          {bids.map((l) => (
            <div key={`b${l.price}`} className="relative grid grid-cols-[1fr_1fr_1fr] py-px">
              <i className="absolute inset-y-0 right-0 bg-ph/15" style={{ width: `${(l.total / max) * 100}%` }} aria-hidden />
              <span className="relative text-ph">{l.price.toFixed(digits)}</span>
              <span className="relative text-right text-dim">{l.size.toFixed(sizeDigits)}</span>
              <span className="relative text-right text-mute">{l.total.toFixed(sizeDigits)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function TradesPanel({ trades, tickSize, lotSize }: { trades: Trade[]; tickSize: number; lotSize: number }) {
  const digits = decimalsOf(tickSize)
  const sizeDigits = decimalsOf(lotSize)
  return (
    <div className="frame flex min-h-0 flex-col" data-testid="trades">
      <div className="frame-head">
        <b>TPE</b>
        <span>recent trades</span>
      </div>
      {trades.length === 0 && <div className="label cursor p-3">waiting for prints</div>}
      <ul className="num max-h-72 overflow-auto p-2 text-[0.64rem]">
        {trades.map((t) => (
          <li key={t.id} className="flex justify-between gap-2 py-px">
            <span className={clsx(t.buy ? 'text-ph' : 'text-red')}>{t.price.toFixed(digits)}</span>
            <span className="text-dim">{t.size.toFixed(sizeDigits)}</span>
            <span className="text-mute">{formatClock(t.at)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
