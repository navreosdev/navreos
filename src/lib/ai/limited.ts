import type { Snapshot } from '@/lib/market-data/snapshot'
import { notablePairs } from '@/lib/narrative-engine/correlation'
import type { NarrativeScore } from '@/lib/narrative-engine/types'
import { formatCompact, formatPct, formatStamp } from '@/lib/format'

/**
 * LIMITED ANALYSIS MODE: deterministic answers built from the snapshot when no model is configured.
 * It recognises a handful of question shapes (analyse X, compare X and Y, which are weakening, market
 * structure, explain score, help) and otherwise prints what it can do. Every number it prints is a field
 * of the snapshot.
 */
const header = (s: Snapshot) => `DATA AS OF ${formatStamp(s.dataAsOf)}${s.sample ? ' · SAMPLE DATASET (live providers unavailable)' : ''}`

function findNarratives(text: string, s: Snapshot): NarrativeScore[] {
  const q = text.toLowerCase()
  const hits: { n: NarrativeScore; pos: number }[] = []
  for (const n of s.narratives) {
    const names = [n.name.toLowerCase(), n.id.replace(/-/g, ' '), n.id, ...aliases(n.id)]
    let best = -1
    for (const name of names) {
      const pos = q.indexOf(name)
      if (pos >= 0 && (best < 0 || pos < best)) best = pos
    }
    if (best >= 0) hits.push({ n, pos: best })
  }
  return hits.sort((a, b) => a.pos - b.pos).map((h) => h.n)
}

function aliases(id: string): string[] {
  switch (id) {
    case 'ai-agents':
      return ['agents', 'ai agent']
    case 'ai-infrastructure':
      return ['ai infra', 'artificial intelligence']
    case 'rwa':
      return ['real world', 'rwa']
    case 'memecoins':
      return ['meme', 'memes']
    case 'defi':
      return ['defi']
    case 'solana-ecosystem':
      return ['solana']
    case 'decentralized-compute':
      return ['compute', 'computing', 'gpu']
    case 'new-chains':
      return ['chains', 'l1', 'layer 1']
    case 'tokenized-assets':
      return ['tokenized', 'tokenised']
    default:
      return []
  }
}

function analysis(n: NarrativeScore, s: Snapshot): string {
  const rank = s.narratives.findIndex((x) => x.id === n.id) + 1
  const comp = (key: string) => n.components.find((c) => c.key === key)
  const lines = [
    `Initializing narrative analysis... ${n.name}`,
    `Rank: ${rank} of ${s.narratives.length} · Strength score: ${n.score.toFixed(1)} / 100 · State: ${n.classification}${n.delta !== null ? ` · 24h score change ${n.delta >= 0 ? '+' : ''}${n.delta.toFixed(1)}` : ''}`,
    `Market momentum: ${valueOf(comp('momentum'))} (24h ${formatPct(n.change24h)}, 7d ${formatPct(n.change7d)}, 30d ${formatPct(n.change30d)})`,
    `Volume acceleration: ${valueOf(comp('volume'))} (24h volume ${formatCompact(n.volume24h)}, turnover ${(n.turnover * 100).toFixed(1)}% of cap)`,
    `Venue activity: ${valueOf(comp('activity'))} (${n.perpCount} Pacifica market${n.perpCount === 1 ? '' : 's'}, OI ${formatCompact(n.perpOpenInterestUsd)}, 24h perp volume ${formatCompact(n.perpVolume24h)})`,
    `Social attention: ${valueOf(comp('attention'))}${n.trendingHits.length ? ` (trending: ${n.trendingHits.join(', ')})` : ' (no asset in the trending list)'}`,
    `Capital flow: ${valueOf(comp('flow'))} (${n.tvlCoverage > 0 ? `24h change in value locked ${n.tvlChange24hUsd >= 0 ? '+' : '-'}${formatCompact(Math.abs(n.tvlChange24hUsd))} on ${formatCompact(n.tvlUsd)} across ${n.tvlCoverage} of ${n.assetCount} assets, DefiLlama` : 'no protocol or chain in this basket reports value locked; not scored'})`,
    `Asset correlation: ${valueOf(comp('correlation'))} (cohesion ${n.cohesion === null ? 'n/a' : n.cohesion.toFixed(2)})`,
    `Volatility (7d, annualised): ${n.volatility7d === null ? 'n/a' : n.volatility7d.toFixed(0) + '%'} · Dominance: ${(n.dominance * 100).toFixed(0)}% in ${n.assets[0]?.symbol ?? '—'}`,
    `Leaders 24h: ${[...n.assets]
      .sort((a, b) => (b.change24h ?? 0) - (a.change24h ?? 0))
      .slice(0, 3)
      .map((a) => `${a.symbol} ${formatPct(a.change24h)}`)
      .join(', ')} · Laggards: ${[...n.assets]
      .sort((a, b) => (a.change24h ?? 0) - (b.change24h ?? 0))
      .slice(0, 3)
      .map((a) => `${a.symbol} ${formatPct(a.change24h)}`)
      .join(', ')}`,
    '',
    `Assessment: ${assessment(n, s)}`,
  ]
  return lines.join('\n')
}

const valueOf = (c: { value: number | null; applied: number } | undefined) => (!c ? 'n/a' : c.value === null ? 'not scored (weight redistributed)' : `${c.value.toFixed(0)} / 100 at ${c.applied.toFixed(0)}% weight`)

function assessment(n: NarrativeScore, s: Snapshot): string {
  const strongest = [...n.components].filter((c) => c.value !== null).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  const top = strongest[0]
  const low = strongest[strongest.length - 1]
  const rel = n.change24h !== null && s.universe.change24h !== null ? n.change24h - s.universe.change24h : null
  const parts = [
    `${n.name} reads ${n.classification.toLowerCase()} at ${n.score.toFixed(0)}: ${top ? `${top.label.toLowerCase()} is the strongest component (${top.value?.toFixed(0)})` : 'no component is scored'}${low && low !== top ? `, ${low.label.toLowerCase()} the weakest (${low.value?.toFixed(0)})` : ''}.`,
    rel !== null ? `Against the universe it is ${rel >= 0 ? 'ahead' : 'behind'} by ${Math.abs(rel).toFixed(1)} points over 24h.` : '',
    n.cohesion !== null ? (n.cohesion > 0.5 ? 'The basket moves as one, which is what a narrative in play looks like.' : 'The assets move more on their own than together, so the theme is not what is driving them today.') : '',
    'This is an indicator of current attention and capital, not a forecast.',
  ]
  return parts.filter(Boolean).join(' ')
}

function compare(ns: NarrativeScore[], s: Snapshot): string {
  const lines = [`Comparing ${ns.map((n) => n.name).join(' vs ')}`]
  const row = (label: string, f: (n: NarrativeScore) => string) => lines.push(`${label}: ${ns.map((n) => `${n.name.split(' ')[0]} ${f(n)}`).join(' | ')}`)
  row('Score', (n) => `${n.score.toFixed(1)} (${n.classification})`)
  row('24h', (n) => formatPct(n.change24h))
  row('7d', (n) => formatPct(n.change7d))
  row('30d', (n) => formatPct(n.change30d))
  row('Cap', (n) => formatCompact(n.marketCap))
  row('Vol 24h', (n) => formatCompact(n.volume24h))
  row('Turnover', (n) => `${(n.turnover * 100).toFixed(1)}%`)
  row('Vol 7d', (n) => (n.volatility7d === null ? 'n/a' : `${n.volatility7d.toFixed(0)}%`))
  row('Cohesion', (n) => (n.cohesion === null ? 'n/a' : n.cohesion.toFixed(2)))
  if (ns.length === 2) {
    const [a, b] = ns as [NarrativeScore, NarrativeScore]
    const i = s.correlation.ids.indexOf(a.id)
    const j = s.correlation.ids.indexOf(b.id)
    const r = i >= 0 && j >= 0 ? s.correlation.matrix[i]?.[j] : null
    lines.push(`Correlation (7d hourly): ${r === null || r === undefined ? 'n/a' : r.toFixed(2)}`)
  }
  const lead = [...ns].sort((x, y) => y.score - x.score)[0] as NarrativeScore
  lines.push('', `Assessment: ${lead.name} carries the higher score (${lead.score.toFixed(0)}) on this snapshot. ${ns.map((n) => `${n.name} is ${n.classification.toLowerCase()}`).join('; ')}. Scores describe the present reading, not where either goes next.`)
  return lines.join('\n')
}

function weakening(s: Snapshot): string {
  const list = s.narratives.filter((n) => n.classification === 'WEAKENING' || n.classification === 'DECLINING')
  if (list.length === 0) return 'Weakening narratives: none. No narrative is classified WEAKENING or DECLINING on this snapshot.'
  return ['Weakening and declining narratives:', ...list.map((n) => `- ${n.name}: ${n.score.toFixed(1)} ${n.classification}, 24h ${formatPct(n.change24h)}, 7d ${formatPct(n.change7d)}${n.delta !== null ? `, score Δ ${n.delta >= 0 ? '+' : ''}${n.delta.toFixed(1)}` : ''}`), '', 'Assessment: these baskets have negative direction on the horizons the model reads. A reading is not a forecast of further decline.'].join('\n')
}

function structure(s: Snapshot): string {
  const top = s.narratives.slice(0, 3)
  const bottom = s.narratives.slice(-3).reverse()
  const pairs = notablePairs(s.correlation, 2)
  const classes = s.narratives.reduce<Record<string, number>>((acc, n) => ({ ...acc, [n.classification]: (acc[n.classification] ?? 0) + 1 }), {})
  return [
    'Market structure',
    `Universe: ${s.universe.assetCount} assets, cap ${formatCompact(s.universe.marketCap)}, 24h ${formatPct(s.universe.change24h)}, 7d ${formatPct(s.universe.change7d)}`,
    `States: ${Object.entries(classes)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')}`,
    `Leading: ${top.map((n) => `${n.name} ${n.score.toFixed(0)}`).join(', ')}`,
    `Trailing: ${bottom.map((n) => `${n.name} ${n.score.toFixed(0)}`).join(', ')}`,
    pairs.highest.length ? `Most correlated: ${pairs.highest.map((p) => `${p.a}↔${p.b} ${p.value.toFixed(2)}`).join('; ')}` : '',
    pairs.lowest.length ? `Least correlated: ${pairs.lowest.map((p) => `${p.a}↔${p.b} ${p.value.toFixed(2)}`).join('; ')}` : '',
    `Perpetual venue: ${s.perps.length} crypto markets, total OI ${formatCompact(s.perps.reduce((a, p) => a + p.openInterestUsd, 0))}, 24h volume ${formatCompact(s.perps.reduce((a, p) => a + p.volume24h, 0))}`,
    '',
    `Assessment: ${top[0] ? `${top[0].name} leads the board` : 'No narrative is scored'}; ${s.universe.change24h !== null && s.universe.change24h >= 0 ? 'the universe is up on the day' : 'the universe is down on the day'}, so read individual scores against that base rate.`,
  ]
    .filter(Boolean)
    .join('\n')
}

const HELP = [
  'LIMITED ANALYSIS MODE recognises:',
  '  analyze <narrative>        · why is <narrative> gaining momentum',
  '  compare <a> and <b>        · which narratives are weakening',
  '  market structure           · explain the score / weights',
  '  top signals                · perps / funding',
  'Narratives: ' + 'AI AGENTS, AI INFRASTRUCTURE, DEPIN, MEMECOINS, REAL WORLD ASSETS, SOLANA ECOSYSTEM, DEFI, PRIVACY, GAMING, NEW CHAINS, DECENTRALIZED COMPUTING, TOKENIZED ASSETS',
  'A configured model (ANTHROPIC_API_KEY) answers free-form questions from the same data.',
].join('\n')

export function limitedAnswer(question: string, s: Snapshot): string {
  const q = question.toLowerCase().trim()
  const found = findNarratives(q, s)
  let body: string
  if (/^(help|\?|commands?)$/.test(q)) body = HELP
  else if (/weaken|declin|losing|fading|cooling/.test(q)) body = weakening(s)
  else if (/structure|overview|regime|whole market|market today|summary/.test(q) && found.length === 0) body = structure(s)
  else if (/score|weight|formula|how (is|are) .*(computed|calculated)|methodology/.test(q) && found.length === 0) body = scoreExplainer(s)
  else if (/top signal|strongest|leading|best narrative|ranking|rank/.test(q) && found.length === 0) body = structure(s)
  else if (/funding|perp|open interest|leverage/.test(q) && found.length === 0) body = perpsNote(s)
  else if (found.length >= 2 || (/compare|versus|\bvs\b/.test(q) && found.length >= 2)) body = compare(found.slice(0, 4), s)
  else if (found.length === 1) body = analysis(found[0] as NarrativeScore, s)
  else body = `No narrative recognised in "${question.trim()}".\n\n${HELP}`
  return `${header(s)}\n${body}`
}

function scoreExplainer(s: Snapshot): string {
  const w = s.weights
  return [
    'Narrative Strength Score = Σ weight × component, over the components with data (weights renormalised to 100).',
    `Weights: momentum ${w.momentum}%, volume acceleration ${w.volume}%, venue activity ${w.activity}%, social attention ${w.attention}%, capital flow ${w.flow}%, asset correlation ${w.correlation}%.`,
    'Each component is a measured ratio mapped to 0–100 through tanh; 50 is neutral. The notes on each component in the Radar detail screen print the exact formula.',
    'Classification: STRONG ≥70; ACCELERATING ≥55 and rising faster than its weekly pace; DECLINING <35 with negative direction; WEAKENING on negative direction; EMERGING otherwise.',
    '',
    'Assessment: the score summarises attention and capital at the data timestamp. It is an indicator, not a prediction, and the weights are yours to change in Settings.',
  ].join('\n')
}

function perpsNote(s: Snapshot): string {
  const byFunding = [...s.perps].sort((a, b) => b.funding - a.funding)
  const hi = byFunding.slice(0, 3)
  const lo = byFunding.slice(-3).reverse()
  return [
    `Perpetual markets on Pacifica (Solana): ${s.perps.length} crypto markets.`,
    `Highest hourly funding (longs pay): ${hi.map((p) => `${p.symbol} ${(p.funding * 100).toFixed(4)}%`).join(', ')}`,
    `Lowest hourly funding (shorts pay): ${lo.map((p) => `${p.symbol} ${(p.funding * 100).toFixed(4)}%`).join(', ')}`,
    `Largest open interest: ${[...s.perps]
      .sort((a, b) => b.openInterestUsd - a.openInterestUsd)
      .slice(0, 5)
      .map((p) => `${p.symbol} ${formatCompact(p.openInterestUsd)}`)
      .join(', ')}`,
    '',
    'Assessment: funding tells you which side is paying to hold; it is a cost of carry, not a direction signal on its own.',
  ].join('\n')
}
