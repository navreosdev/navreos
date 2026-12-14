'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'

import { Meter } from '@/components/ui/Meter'
import { Sparkline } from '@/components/ui/Sparkline'
import { usePerps } from '@/hooks/use-perps'
import { useSnapshot } from '@/hooks/use-snapshot'
import { formatCompact, formatPct, formatPrice, toneOf } from '@/lib/format'

/** The four engines, each with a small live demonstration driven by the same data the application uses. */
export function IntelligenceLayer() {
  const { snapshot } = useSnapshot()
  const { markets } = usePerps()
  const [engineIdx, setEngineIdx] = useState(0)
  const [blend, setBlend] = useState(50)
  const [sym, setSym] = useState('SOL')
  const narratives = snapshot?.narratives ?? []
  const chosen = narratives[Math.min(engineIdx, Math.max(0, narratives.length - 1))] ?? null
  const forgeA = narratives[0]?.assets[0] ?? null
  const forgeB = narratives[0]?.assets[1] ?? null
  const forgeIndex = useMemo(() => {
    if (!forgeA || !forgeB || forgeA.spark.length < 2 || forgeB.spark.length < 2) return []
    const n = Math.min(forgeA.spark.length, forgeB.spark.length)
    const a = forgeA.spark.slice(-n)
    const b = forgeB.spark.slice(-n)
    const wa = blend / 100
    return a.map((p, i) => wa * (p / (a[0] as number)) * 100 + (1 - wa) * ((b[i] as number) / (b[0] as number)) * 100)
  }, [forgeA, forgeB, blend])
  const market = markets.find((m) => m.symbol === sym) ?? markets[0] ?? null
  const topFour = narratives.slice(0, 6)
  return (
    <section id="intelligence" className="border-b border-line">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="label" data-reveal>
          § 02 · THE INTELLIGENCE LAYER
        </div>
        <h2 className="display mt-3 text-[clamp(2rem,5vw,3.6rem)] text-ink" data-reveal="wipe">
          SEE WHAT THE MARKET <span className="text-ph">IS BECOMING.</span>
        </h2>
        <p className="mt-4 max-w-2xl text-sm text-dim" data-reveal>
          Four engines share one data spine: discovery, measurement, construction and execution. Every demonstration below runs on the current snapshot, not on a mock.
        </p>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {/* 1 radar */}
          <article className="frame flex flex-col" data-reveal>
            <div className="frame-head">
              <b>01</b>
              <span>NARRATIVE RADAR</span>
              <span className="ml-auto normal-case tracking-normal text-[0.62rem] text-mute">discover emerging market narratives</span>
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
              <p className="text-xs text-dim">Fourteen narratives scored 0–100 on momentum, volume, venue activity, attention, flow and cohesion. Pick a blip.</p>
              <div className="relative h-44 overflow-hidden border border-line bg-bg">
                <div className="absolute inset-0 grid place-items-center">
                  <div className="relative h-40 w-40 rounded-full border border-line">
                    <div className="absolute inset-[25%] rounded-full border border-line" />
                    <div className="absolute inset-[50%] h-px w-px" />
                    <div className="absolute inset-0 animate-[radarSpin_4s_linear_infinite] rounded-full motion-reduce:animate-none" style={{ background: 'conic-gradient(from 0deg, rgba(57,255,120,0) 0 80%, rgba(57,255,120,0.3) 100%)' }} />
                    {topFour.map((n, i) => {
                      const a = (i / topFour.length) * Math.PI * 2
                      const d = ((100 - n.score) / 100) * 50
                      return (
                        <button key={n.id} type="button" onClick={() => setEngineIdx(i)} title={`${n.name} ${n.score.toFixed(0)}`} aria-label={`${n.name} ${n.score.toFixed(0)}`} className={`absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${chosen?.id === n.id ? 'bg-ink ring-2 ring-ph' : 'bg-ph'}`} style={{ left: `${50 + Math.cos(a - Math.PI / 2) * d}%`, top: `${50 + Math.sin(a - Math.PI / 2) * d}%` }} />
                      )
                    })}
                  </div>
                </div>
              </div>
              <div className="text-xs">
                {chosen ? (
                  <>
                    <span className="text-ph">{chosen.name}</span> <span className="num text-ink">{chosen.score.toFixed(1)}</span> <span className="text-mute">{chosen.classification}</span>
                  </>
                ) : (
                  <span className="text-mute">acquiring…</span>
                )}
              </div>
              <Link href="/radar" className="btn btn-sm self-start">
                open radar
              </Link>
            </div>
          </article>
          {/* 2 quant */}
          <article className="frame flex flex-col" data-reveal data-delay="100">
            <div className="frame-head">
              <b>02</b>
              <span>QUANT ENGINE</span>
              <span className="ml-auto normal-case tracking-normal text-[0.62rem] text-mute">measure narrative strength and momentum</span>
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
              <label className="flex items-center gap-2 text-xs text-dim">
                narrative
                <select value={chosen?.id ?? ''} onChange={(e) => setEngineIdx(narratives.findIndex((n) => n.id === e.target.value))} className="flex-1 text-xs" aria-label="Narrative to measure">
                  {narratives.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </label>
              <ul className="space-y-1.5">
                {(chosen?.components ?? []).map((c) => (
                  <li key={c.key} className="grid grid-cols-[8.75rem_1fr_2.5rem] items-center gap-2 text-[0.68rem]">
                    <span className="truncate text-dim">{c.label}</span>
                    <Meter value={c.value} />
                    <span className="num text-right text-ink">{c.value === null ? 'n/a' : c.value.toFixed(0)}</span>
                  </li>
                ))}
              </ul>
              <div className="text-xs text-mute">
                score <span className="num text-ph">{chosen ? chosen.score.toFixed(1) : '—'}</span> · 24h <span className={`num ${toneOf(chosen?.change24h)}`}>{formatPct(chosen?.change24h)}</span> · 7d <span className={`num ${toneOf(chosen?.change7d)}`}>{formatPct(chosen?.change7d)}</span>
              </div>
              <Link href="/quant" className="btn btn-sm self-start">
                open quant engine
              </Link>
            </div>
          </article>
          {/* 3 forge */}
          <article className="frame flex flex-col" data-reveal data-delay="150">
            <div className="frame-head">
              <b>03</b>
              <span>INDEX FORGE</span>
              <span className="ml-auto normal-case tracking-normal text-[0.62rem] text-mute">construct thematic market indices</span>
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
              <p className="text-xs text-dim">
                A two-asset basket from {narratives[0]?.name ?? 'the leading narrative'}: {forgeA?.symbol ?? '—'} and {forgeB?.symbol ?? '—'} over 7 days. Drag the weight.
              </p>
              <label className="flex items-center gap-3 text-[0.68rem]">
                <span className="w-14 text-ink">{forgeA?.symbol ?? 'A'}</span>
                <input type="range" min={0} max={100} value={blend} onChange={(e) => setBlend(Number(e.target.value))} className="flex-1 accent-[var(--color-ph)]" aria-label="Weight of the first asset" />
                <span className="w-14 text-right text-ink">{forgeB?.symbol ?? 'B'}</span>
              </label>
              <div className="flex items-center gap-3 border border-line bg-bg p-2">
                <Sparkline values={forgeIndex} width={200} height={48} fill />
                <div className="text-[0.68rem]">
                  <div className="label">index 7d</div>
                  <div className={`num text-lg ${toneOf(forgeIndex.length ? (forgeIndex[forgeIndex.length - 1] as number) - 100 : 0)}`}>{forgeIndex.length ? formatPct((forgeIndex[forgeIndex.length - 1] as number) - 100) : '—'}</div>
                  <div className="text-mute">
                    {blend}% / {100 - blend}%
                  </div>
                </div>
              </div>
              <Link href="/forge" className="btn btn-sm self-start">
                open index forge
              </Link>
            </div>
          </article>
          {/* 4 perps */}
          <article className="frame flex flex-col" data-reveal data-delay="200">
            <div className="frame-head">
              <b>04</b>
              <span>PERP TERMINAL</span>
              <span className="ml-auto normal-case tracking-normal text-[0.62rem] text-mute">access narrative-based perpetual markets</span>
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
              <div className="flex flex-wrap gap-1">
                {['SOL', 'BTC', 'ETH', 'HYPE', 'PUMP', 'WIF'].map((s) => (
                  <button key={s} type="button" onClick={() => setSym(s)} className={`tag ${sym === s ? 'tag-ph' : ''}`}>
                    {s}
                  </button>
                ))}
              </div>
              {market ? (
                <div className="grid grid-cols-2 gap-2 border border-line bg-bg p-3 text-[0.7rem] sm:grid-cols-4">
                  <div>
                    <div className="label">mark</div>
                    <div className="num text-ph">{formatPrice(market.mark)}</div>
                  </div>
                  <div>
                    <div className="label">24h</div>
                    <div className={`num ${toneOf(market.change24h)}`}>{formatPct(market.change24h)}</div>
                  </div>
                  <div>
                    <div className="label">funding/h</div>
                    <div className={`num ${toneOf(market.funding)}`}>{(market.funding * 100).toFixed(4)}%</div>
                  </div>
                  <div>
                    <div className="label">open interest</div>
                    <div className="num text-ink">{formatCompact(market.openInterestUsd)}</div>
                  </div>
                </div>
              ) : (
                <div className="border border-dashed border-line p-3 text-xs text-mute">venue unreachable</div>
              )}
              <p className="text-xs text-dim">Live marks and funding from Pacifica on Solana. Orders run in a labelled paper account by default; a wallet-signed live adapter is a configuration away.</p>
              <Link href="/perps" className="btn btn-sm self-start">
                open perp terminal
              </Link>
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}
