'use client'

import Link from 'next/link'

import { CountUp } from '@/components/animations/CountUp'
import { Meter } from '@/components/ui/Meter'
import { useSnapshot } from '@/hooks/use-snapshot'
import { formatCompact } from '@/lib/format'
import { notablePairs } from '@/lib/narrative-engine/correlation'

/** Six readings from the snapshot. Each panel names the narrative or pair it was read from. */
export function QuantIntelligence() {
  const { snapshot } = useSnapshot()
  const n = snapshot?.narratives ?? []
  const byMomentum = [...n].sort((a, b) => (b.change24h ?? -99) - (a.change24h ?? -99))[0]
  const byFlow = [...n].sort((a, b) => (b.components.find((c) => c.key === 'flow')?.value ?? 0) - (a.components.find((c) => c.key === 'flow')?.value ?? 0))[0]
  const byVol = [...n].filter((x) => x.volatility7d !== null).sort((a, b) => (b.volatility7d ?? 0) - (a.volatility7d ?? 0))[0]
  const pairs = snapshot ? notablePairs(snapshot.correlation, 1) : null
  const topPair = pairs?.highest[0]
  const byDominance = [...n].sort((a, b) => b.dominance - a.dominance)[0]
  const lead = n[0]
  const coverage = lead ? lead.components.filter((c) => c.value !== null).length / lead.components.length : 0
  const liveShare = snapshot ? snapshot.sources.filter((s) => s.state === 'live').length / snapshot.sources.length : 0
  const confidence = Math.round(100 * (0.6 * coverage + 0.4 * liveShare))
  const panels = [
    { label: 'NARRATIVE MOMENTUM', value: byMomentum?.change24h ?? 0, digits: 2, suffix: '%', meter: byMomentum ? (byMomentum.components.find((c) => c.key === 'momentum')?.value ?? null) : null, sub: byMomentum ? `${byMomentum.name} · strongest 24h move` : 'reading…', href: byMomentum ? `/radar/${byMomentum.id}` : '/radar' },
    { label: 'CAPITAL FLOW', value: byFlow?.components.find((c) => c.key === 'flow')?.value ?? 0, digits: 0, suffix: '', meter: byFlow?.components.find((c) => c.key === 'flow')?.value ?? null, sub: byFlow ? `${byFlow.name} · 24h change in value locked (DefiLlama)` : 'reading…', href: '/quant#flow' },
    { label: 'VOLATILITY', value: byVol?.volatility7d ?? 0, digits: 0, suffix: '%', meter: byVol ? Math.min(100, (byVol.volatility7d ?? 0) / 2) : null, sub: byVol ? `${byVol.name} · 7d annualised, highest` : 'reading…', href: '/quant#volatility' },
    { label: 'CORRELATION', value: topPair ? topPair.value : 0, digits: 2, suffix: '', meter: topPair ? topPair.value * 100 : null, sub: topPair ? `${topPair.a} ↔ ${topPair.b} · most correlated pair` : 'reading…', href: '/quant#correlation' },
    { label: 'ASSET CONCENTRATION', value: byDominance ? byDominance.dominance * 100 : 0, digits: 0, suffix: '%', meter: byDominance ? byDominance.dominance * 100 : null, sub: byDominance ? `${byDominance.name} · ${byDominance.assets[0]?.symbol ?? ''} share of the basket` : 'reading…', href: byDominance ? `/radar/${byDominance.id}` : '/radar' },
    { label: 'SIGNAL CONFIDENCE', value: confidence, digits: 0, suffix: '', meter: confidence, sub: snapshot ? `${Math.round(coverage * 100)}% components scored · ${Math.round(liveShare * 100)}% sources live` : 'reading…', href: '/docs#model' },
  ]
  return (
    <section id="quant" className="border-b border-line bg-bg2/40">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="label" data-reveal>
          § 06 · QUANT INTELLIGENCE
        </div>
        <h2 className="display mt-3 text-[clamp(2rem,5vw,3.6rem)] text-ink" data-reveal="wipe">
          INTELLIGENCE <span className="text-ph">BEFORE EXECUTION.</span>
        </h2>
        <p className="mt-4 max-w-2xl text-sm text-dim" data-reveal>
          Six readings the engine takes before anyone touches an order. Each one names the narrative it came from{snapshot ? ` and is computed from ${formatCompact(snapshot.universe.assetCount, 0)} assets` : ''}.
        </p>
        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {panels.map((p, i) => (
            <Link key={p.label} href={p.href} className="frame group flex flex-col gap-3 p-4 hover:border-ph2" data-reveal data-delay={String(i * 80)}>
              <div className="label group-hover:text-ph">{p.label}</div>
              <div className="display text-4xl text-ph">{snapshot ? <CountUp value={p.value} digits={p.digits} suffix={p.suffix} /> : '—'}</div>
              <Meter value={p.meter} />
              <div className="text-[0.68rem] text-dim">{p.sub}</div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
