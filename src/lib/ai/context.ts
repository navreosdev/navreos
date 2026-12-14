import type { Snapshot } from '@/lib/market-data/snapshot'
import { formatCompact, formatPct, formatStamp } from '@/lib/format'

/**
 * The evidence the agent is allowed to reason from: a compact text rendering of the snapshot. The model is
 * told that everything outside this document is unknown to it, and the limited engine reads the same lines.
 */
export function buildContext(snapshot: Snapshot): string {
  const lines: string[] = []
  lines.push(`DATA TIMESTAMP: ${formatStamp(snapshot.dataAsOf)}${snapshot.sample ? ' (SAMPLE DATASET, not live)' : ''}`)
  lines.push(`SOURCES: ${snapshot.sources.map((s) => `${s.label}=${s.state}`).join('; ')}`)
  lines.push(`WEIGHTS (%): momentum ${snapshot.weights.momentum}, volume ${snapshot.weights.volume}, activity ${snapshot.weights.activity}, attention ${snapshot.weights.attention}, flow ${snapshot.weights.flow}, correlation ${snapshot.weights.correlation}`)
  lines.push(`UNIVERSE: ${snapshot.universe.assetCount} assets, market cap ${formatCompact(snapshot.universe.marketCap)}, 24h volume ${formatCompact(snapshot.universe.volume24h)}, 24h ${formatPct(snapshot.universe.change24h)}, 7d ${formatPct(snapshot.universe.change7d)}`)
  lines.push('')
  lines.push('NARRATIVES (ranked by strength score 0-100):')
  snapshot.narratives.forEach((n, i) => {
    const comps = n.components.map((c) => `${c.key}=${c.value === null ? 'n/a' : c.value.toFixed(0)}`).join(' ')
    lines.push(`${i + 1}. ${n.name} [${n.id}] score ${n.score.toFixed(1)} ${n.classification}${n.delta !== null ? ` (Δ24h ${n.delta >= 0 ? '+' : ''}${n.delta.toFixed(1)})` : ''} | 1h ${formatPct(n.change1h)} 24h ${formatPct(n.change24h)} 7d ${formatPct(n.change7d)} 30d ${formatPct(n.change30d)} | cap ${formatCompact(n.marketCap)} vol24h ${formatCompact(n.volume24h)} turnover ${(n.turnover * 100).toFixed(1)}% | vol7d ${n.volatility7d === null ? 'n/a' : n.volatility7d.toFixed(0) + '%'} cohesion ${n.cohesion === null ? 'n/a' : n.cohesion.toFixed(2)} dominance ${(n.dominance * 100).toFixed(0)}% | perps ${n.perpCount} (OI ${formatCompact(n.perpOpenInterestUsd)}, vol ${formatCompact(n.perpVolume24h)}) | value locked ${n.tvlCoverage > 0 ? `${formatCompact(n.tvlUsd)} (24h ${n.tvlChange24hUsd >= 0 ? '+' : '-'}${formatCompact(Math.abs(n.tvlChange24hUsd))}, ${n.tvlCoverage}/${n.assetCount} assets, DefiLlama${n.tvlSources.length ? `: ${n.tvlSources.join(', ')}` : ''})` : 'none reported'} | components ${comps}${n.trendingHits.length ? ` | trending: ${n.trendingHits.join(',')}` : ''}`)
    lines.push(`   assets: ${n.assets.map((a) => `${a.symbol} ${formatPct(a.change24h)}/${formatPct(a.change7d)} w${(a.weight * 100).toFixed(0)}%${a.perp ? ' perp' : ''}`).join(', ')}`)
  })
  lines.push('')
  const c = snapshot.correlation
  if (c.ids.length) {
    lines.push('CORRELATION (7d hourly returns between narrative indices):')
    for (let i = 0; i < c.ids.length; i += 1) {
      const row = c.matrix[i] ?? []
      lines.push(`${c.names[i]}: ${c.names.map((name, j) => (i === j ? null : `${name} ${row[j] === null || row[j] === undefined ? 'n/a' : (row[j] as number).toFixed(2)}`)).filter(Boolean).join('; ')}`)
    }
  }
  lines.push('')
  lines.push(`PERPETUAL MARKETS (Pacifica, Solana; ${snapshot.perps.length} crypto markets): ${snapshot.perps
    .slice(0, 30)
    .map((p) => `${p.symbol} mark ${p.mark} 24h ${formatPct(p.change24h)} funding/h ${(p.funding * 100).toFixed(4)}% OI ${formatCompact(p.openInterestUsd)} vol ${formatCompact(p.volume24h)}`)
    .join('; ')}`)
  return lines.join('\n')
}

export const SYSTEM_PROMPT = `You are NAVREOS, the quant research assistant of a narrative-intelligence terminal. You answer in a terse, analytical register, like a trading desk note on a monochrome terminal: short lines, plain words, numbers with units, no marketing.

Rules you never break:
1. Use ONLY the figures in the DATA block of the user's turn. If something is not there, say "not in the current snapshot". Never invent a price, a flow, a transaction, a statistic or a forecast.
2. Start every answer with a line "DATA AS OF <timestamp>" copied from the DATA block, and note when the block says SAMPLE DATASET.
3. Explain scores by their components and the model notes; call the score an analytical indicator, never a prediction. Do not recommend buying or selling. If asked for a prediction, decline in one line and give the evidence instead.
4. Prefer structured output: a header line, then short "label: value" lines, then an "Assessment:" paragraph of at most four sentences.
5. Keep answers under 220 words unless the user asks for a comparison of more than two narratives.`
