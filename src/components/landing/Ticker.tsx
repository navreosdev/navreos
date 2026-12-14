'use client'

import { usePerps } from '@/hooks/use-perps'
import { formatPct, formatPrice, toneOf } from '@/lib/format'

/** A slow marquee of the venue's perpetual markets. Live marks from the stream; pauses on hover. */
export function Ticker({ className }: { className?: string }) {
  const { markets, state } = usePerps()
  const rows = markets.slice(0, 40)
  if (rows.length === 0) {
    return (
      <div className={`overflow-hidden border-y border-line bg-bg2/70 px-3 py-1.5 text-[0.68rem] text-mute ${className ?? ''}`} data-testid="ticker">
        {state === 'off' ? 'market tape unavailable' : 'acquiring market tape…'}
      </div>
    )
  }
  const items = [...rows, ...rows]
  return (
    <div className={`overflow-hidden border-y border-line bg-bg2/70 ${className ?? ''}`} data-testid="ticker" aria-label="Perpetual market tape">
      <div className="marquee py-1.5 text-[0.68rem]">
        {items.map((m, i) => (
          <span key={`${m.symbol}-${i}`} className="flex items-center gap-2 px-4">
            <span className="text-ink">{m.symbol}</span>
            <span className="num text-ph">{formatPrice(m.mark)}</span>
            <span className={`num ${toneOf(m.change24h)}`}>{formatPct(m.change24h)}</span>
            <span className="text-line2">│</span>
          </span>
        ))}
      </div>
      {state === 'sample' && <div className="border-t border-amber/40 px-3 py-0.5 text-[0.6rem] text-amber">SAMPLE DATA · venue unreachable</div>}
    </div>
  )
}
