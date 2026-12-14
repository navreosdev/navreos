import type { Metadata } from 'next'
import Link from 'next/link'

import { MethodologyLive } from '@/components/index-markets/MethodologyLive'
import { PageHead } from '@/components/os/PageHead'
import { SOURCES, VENUES } from '@/config/site'
import { formatCompact, formatRate } from '@/lib/format'
import { INDEX_ADAPTERS, VENUE_RESEARCH } from '@/lib/index-markets/adapters'
import { CATEGORY_LABELS, INDEX_DEFINITIONS } from '@/lib/index-markets/definitions'
import { scheduleLabel } from '@/lib/index-markets/engine'
import { AGED_COINGECKO_MS, DEGRADED_CARRIED_WEIGHT, FRESH_PACIFICA_MS, HALT_CARRIED_WEIGHT, MAX_CARRY_MS, MAX_COINGECKO_MS, STALE_COINGECKO_MS } from '@/lib/index-markets/quotes'
import { indexStoreLabel } from '@/lib/index-markets/store'
import { RING_SIZE, WEIGHTING_LABELS } from '@/lib/index-markets/types'

export const metadata: Metadata = { title: 'Index Methodology', description: 'How NAVREOS index markets are built: weighting, eligibility, rebalancing, price sources, funding, risk.' }

const SECTIONS = [
  ['calculation', 'INDEX CALCULATION'],
  ['weighting', 'WEIGHTING'],
  ['eligibility', 'ELIGIBILITY'],
  ['rebalancing', 'REBALANCING'],
  ['prices', 'PRICE SOURCES & ORACLE'],
  ['candles', 'CANDLES & HISTORY'],
  ['funding', 'FUNDING'],
  ['contract', 'CONTRACT TERMS'],
  ['catalogue', 'INDEX CATALOGUE'],
  ['execution', 'EXECUTION STATUS'],
  ['risk', 'RISK DISCLOSURES'],
  ['freshness', 'DATA FRESHNESS'],
] as const

const pct = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`
const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`

export default function Page() {
  return (
    <div className="p-3 sm:p-4" data-testid="methodology">
      <PageHead code="09" title="INDEX METHODOLOGY" sub="Everything an index market prints follows from these rules and from recorded prices. The rules are versioned; a change creates a new version from a stated date and never rewrites history." right={<Link href="/markets" className="tag hover:text-ph">index markets</Link>} />
      <nav aria-label="Sections" className="mb-4 flex flex-wrap gap-1">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="tag hover:text-ph">
            {label}
          </a>
        ))}
      </nav>
      <div className="space-y-4 text-[0.72rem] leading-relaxed text-dim">
        <Doc id="calculation" code="CAL" title="index calculation">
          <p>
            An index holds <span className="text-ink">units</span> of its constituents. <span className="text-ink">Index value = Σ units<sub>i</sub> × price<sub>i</sub></span>. At inception the value is the base, <span className="text-ink">1,000</span>, and units<sub>i</sub> = 1,000 × w<sub>i</sub> ÷ price<sub>i</sub>. At every rebalance the basket is first valued at current prices, then the units are reset so that each constituent holds its new target weight of that value: units<sub>i</sub> = value × w<sub>i</sub> ÷ price<sub>i</sub>. Between rebalances the weights drift with prices, exactly like a held portfolio.
          </p>
          <p className="mt-2">
            This is the same arithmetic as chaining weighted returns: <span className="text-ink">value<sub>t</sub> = value<sub>t−1</sub> × (1 + Σ w<sub>i,t−1</sub> × r<sub>i,t</sub>)</span> with w the drifted weights, so the index return over any period is the weighted sum of its constituents&apos; returns. Weights always sum to 100%; a constituent without a price keeps the last price it was valued at and the index is marked accordingly (see price sources). A composition, once recorded, is replayed and never recomputed: a historical index value does not change when today&apos;s data changes.
          </p>
        </Doc>

        <Doc id="weighting" code="WGT" title="weighting">
          <ul className="list-disc space-y-1 pl-4">
            <li>
              <span className="text-ink">Equal weight</span>: raw<sub>i</sub> = 1 for every eligible constituent.
            </li>
            <li>
              <span className="text-ink">Market-cap weight</span>: raw<sub>i</sub> = market capitalisation (USD) at the rebalance.
            </li>
            <li>
              <span className="text-ink">Volume weight</span>: raw<sub>i</sub> = 24-hour traded volume (USD) at the rebalance.
            </li>
            <li>
              <span className="text-ink">Custom weight</span>: raw<sub>i</sub> = the published number for that constituent.
            </li>
          </ul>
          <p className="mt-2">
            Raw weights are normalised to 100%, then the minimum and maximum allocation of the index are applied by redistribution: a constituent above the maximum is held at the maximum and its excess is spread over the others in proportion; a constituent below the minimum is lifted to it; the procedure repeats until nothing moves. When a cap cannot be honoured (for example a 30% maximum with three assets), the cap is widened to the equal weight and the record says so. The final weights are rounded to eight decimals with the residual placed on the largest, so they sum to exactly 100%.
          </p>
        </Doc>

        <Doc id="eligibility" code="ELG" title="eligibility">
          <p>
            Constituents are fixed CoinGecko ids per index version (the narrative mapping may change; an index changes only through a new version). At each rebalance a constituent is eligible when it has a current price above zero, a 24-hour volume reading at or above the index&apos;s liquidity floor, and the quantity the weighting method needs (a market capitalisation, a volume, a custom weight). An ineligible constituent is excluded with the reason recorded on the rebalance; it re-enters at the next rebalance at which it qualifies. An index needs at least two eligible constituents; at inception it needs the larger of two and 60% of its constituents to have a price.
          </p>
        </Doc>

        <Doc id="rebalancing" code="RBL" title="rebalancing">
          <p>
            Schedules are <span className="text-ink">daily</span> (00:00 UTC), <span className="text-ink">weekly</span> (Monday 00:00 UTC) and <span className="text-ink">monthly</span> (the 1st, 00:00 UTC). An index may add a <span className="text-ink">threshold</span>: when any drifted weight is the stated number of percentage points away from its target, a rebalance fires, at most once an hour. A <span className="text-ink">manual</span> kind exists for operator interventions and would be recorded like the others.
          </p>
          <p className="mt-2">
            Every rebalance records the weights before, the weights after, the prices used, the index value, the time it was due and the time it executed, the reason, and the calculation step by step. A scheduled rebalance that could not run at its due time (the engine was not running, or the index was degraded) executes at the next opportunity and shows both times; it is never back-dated. History before the engine first ran is <span className="text-ink">reconstructed</span> from daily closes and marked as such: inception on the first day enough constituents have a close, scheduled and threshold rebalances at each day&apos;s close, historical market caps approximated as today&apos;s cap scaled by price (constant supply), historical volumes taken as today&apos;s. Once recorded, no composition is modified retroactively.
          </p>
        </Doc>

        <Doc id="prices" code="ORC" title="price sources and oracle methodology">
          <p>Each constituent takes one validated price per tick, in this order of preference:</p>
          <ol className="mt-1 list-decimal space-y-1 pl-4">
            <li>
              <span className="text-ink">{VENUES.pacifica.name} mark</span> of the constituent&apos;s perpetual market when it is at most {FRESH_PACIFICA_MS / 1000} seconds old (1000-lot markets are divided by 1,000).
            </li>
            <li>
              <span className="text-ink">{SOURCES.coingecko.name}</span> price of the market snapshot with its own timestamp: marked <span className="text-amber">stale</span> after {minutes(STALE_COINGECKO_MS)}, <span className="text-amber">aged</span> after {minutes(AGED_COINGECKO_MS)} (some tokenised assets are priced once a day; an aged price counts like a carried one for the index freshness), refused after {Math.round(MAX_COINGECKO_MS / 3_600_000)} hours.
            </li>
            <li>
              The <span className="text-ink">last recorded price</span>, carried for at most {minutes(MAX_CARRY_MS)} and marked <span className="text-red">carried</span>.
            </li>
          </ol>
          <p className="mt-2">
            Index freshness follows the weight that rests on each kind of price: <span className="text-ph">LIVE</span> when every constituent is fresh; <span className="text-amber">STALE</span> when some weight is on stale or carried prices; <span className="text-amber">DEGRADED</span> when more than {pct(DEGRADED_CARRIED_WEIGHT)} of weight is carried or aged; <span className="text-red">HALTED</span> when more than {pct(HALT_CARRIED_WEIGHT)} is carried or aged, or a constituent has no acceptable price at all. A halted or degraded index does not rebalance; a halted market accepts reduce-only orders. The <span className="text-ink">as-of</span> time of an index is the oldest timestamp among the prices used. Nothing is interpolated or estimated; when every provider fails, the screens show the recorded development dataset under a SAMPLE label and the engine stores nothing.
          </p>
        </Doc>

        <Doc id="candles" code="OHL" title="candles and history">
          <p>
            While it runs, the engine records one mark per minute into candle rings for every interval (1m {RING_SIZE['1m']}, 5m {RING_SIZE['5m']}, 15m {RING_SIZE['15m']}, 1h {RING_SIZE['1h']}, 4h {RING_SIZE['4h']}, 1d {RING_SIZE['1d']}, 1w {RING_SIZE['1w']} candles). Those candles have a real open, high, low and close. Older history is <span className="text-ink">derived</span> from provider closes valued against the recorded compositions ({SOURCES.defillama.name} daily closes for 1d and 1w, hourly and 15-minute closes for 1h, 4h and 15m): one sample per bucket, open = previous close, no intraday range. Where both exist for the same bucket, the engine&apos;s candle is shown; the chart says where its history comes from. 24-hour change, high and low come from the 15-minute candles when they reach back a day, otherwise against the previous daily close. &ldquo;Basket volume&rdquo; is the basket-weighted 24-hour volume of the constituents (the underlying market), never a volume of this perpetual.
          </p>
        </Doc>

        <Doc id="funding" code="FND" title="funding">
          <p>
            Funding settles every hour. The rate is <span className="text-ink">Σ w<sub>i</sub> × f<sub>i</sub></span> over the constituents that have a {VENUES.pacifica.name} perpetual market, with f<sub>i</sub> the venue&apos;s published hourly rate at the reading and w<sub>i</sub> the drifted weight; constituents without a venue market contribute nothing and the <span className="text-ink">coverage</span> states how much weight that leaves out. The rate is capped at the market&apos;s limit per interval. Positive means longs pay shorts. A paper market has no order book, so no premium is measured and no rate is invented: without any venue coverage there is no funding. Readings are stored hourly and shown as history with their legs.
          </p>
        </Doc>

        <Doc id="contract" code="CTR" title="contract terms">
          <p>
            Every index perpetual is isolated-margin. Maintenance margin is half the initial margin at the market&apos;s maximum leverage, which is the convention of the venues this terminal reads. The paper engine decides fills (at the index mark, plus a printed 0.05% simulated impact for market orders), liquidations (when the loss eats the margin down to maintenance) and funding; the browser only displays. On a real venue the venue&apos;s own figures would be the source of truth for positions and liquidations.
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="tbl w-full text-[0.66rem]">
              <thead>
                <tr>
                  <th className="text-left">contract</th>
                  <th className="r">max lev</th>
                  <th className="r">maintenance</th>
                  <th className="r">tick · lot</th>
                  <th className="r">order notional</th>
                  <th className="r">max position</th>
                  <th className="r">fees</th>
                  <th className="r">funding cap / h</th>
                </tr>
              </thead>
              <tbody>
                {INDEX_DEFINITIONS.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <Link href={`/markets/${d.id}`} className="text-ink hover:text-ph">
                        {d.perp.symbol}
                      </Link>
                    </td>
                    <td className="r num">{d.perp.maxLeverage}x</td>
                    <td className="r num">{pct(d.perp.maintenanceMargin, 1)}</td>
                    <td className="r num">
                      {d.perp.tickSize} · {d.perp.lotSize}
                    </td>
                    <td className="r num">
                      {d.perp.minNotional} – {formatCompact(d.perp.maxOrderNotional, 0)}
                    </td>
                    <td className="r num">{formatCompact(d.perp.maxPositionNotional, 0)}</td>
                    <td className="r num">
                      {(d.perp.takerFee * 100).toFixed(2)} / {(d.perp.makerFee * 100).toFixed(2)}%
                    </td>
                    <td className="r num">{formatRate(d.perp.fundingCapPerInterval, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Doc>

        <Doc id="catalogue" code="CAT" title={`index catalogue · ${INDEX_DEFINITIONS.length} indices`}>
          <div className="space-y-3">
            {INDEX_DEFINITIONS.map((d) => {
              const m = d.methodology
              return (
                <div key={d.id} id={d.id} className="scroll-mt-14 border border-line p-3" data-testid={`methodology-${d.id}`}>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <Link href={`/markets/${d.id}`} className="text-sm font-semibold text-ink hover:text-ph">
                      {d.name}
                    </Link>
                    <span className="num text-mute">
                      {d.symbol} · {d.perp.symbol} · {CATEGORY_LABELS[d.category]} · v{m.version} from {m.effectiveFrom}
                    </span>
                  </div>
                  <p className="mt-1">{d.description}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[0.66rem] sm:grid-cols-4">
                    <dt className="text-mute">weighting</dt>
                    <dd className="text-ink">{WEIGHTING_LABELS[m.weighting]}</dd>
                    <dt className="text-mute">allocation</dt>
                    <dd className="text-ink">
                      {pct(m.minWeight)} – {pct(m.maxWeight)}
                    </dd>
                    <dt className="text-mute">liquidity floor</dt>
                    <dd className="text-ink">{formatCompact(m.minLiquidityUsd, 0)} USD / 24h</dd>
                    <dt className="text-mute">rebalance</dt>
                    <dd className="text-ink">
                      {scheduleLabel[m.rebalance.schedule]}
                      {m.rebalance.thresholdPct !== null ? `, or at ${m.rebalance.thresholdPct} pp drift` : ''}
                    </dd>
                  </dl>
                  <p className="mt-2 text-[0.66rem]">
                    <span className="text-mute">constituents:</span> {m.constituents.map((id) => (m.customWeights ? `${id} ${m.customWeights[id]}` : id)).join(', ')}
                  </p>
                </div>
              )
            })}
          </div>
        </Doc>

        <Doc id="execution" code="EXE" title="execution status">
          <p>
            <span className="text-ink">{INDEX_ADAPTERS.paper.label}</span> (available): {INDEX_ADAPTERS.paper.note}
          </p>
          <p className="mt-2">
            <span className="text-ink">{INDEX_ADAPTERS.venue.label}</span>: {INDEX_ADAPTERS.venue.note} The adapter is declared so that the ticket, the account panel and the risk engine do not change when a venue appears. Research as of 2026-12-14:
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {VENUE_RESEARCH.map((r) => (
              <li key={r.venue}>
                <span className="text-ink">{r.venue}</span>: {r.finding}
              </li>
            ))}
          </ul>
          <p className="mt-2">Rules for any real adapter: a real order is built from the ticket, shown as the exact transaction the wallet is asked to sign, sent only after the wallet approves it, and called executed only after the chain confirms it. No execution is simulated as on-chain, no transaction hash is invented, and the venue remains the source of truth for positions and liquidations. Single constituents already trade this way on {VENUES.pacifica.name} from the perp terminal.</p>
        </Doc>

        <Doc id="risk" code="RSK" title="risk disclosures">
          <ul className="list-disc space-y-1 pl-4">
            <li>Perpetual futures are leveraged instruments. A position can lose all of its margin; at the maximum leverage the liquidation estimate sits a few percent from the entry.</li>
            <li>An index is a calculation over public prices under the published rules. It is not a fund, not a token and not a claim on any asset; no one holds the basket.</li>
            <li>Constituent prices come from third-party providers with their own outages. The freshness state, the as-of time and the source of every constituent price are shown, and a halted index refuses new risk.</li>
            <li>Historical compositions before the engine first ran are reconstructed from daily closes with the approximations stated above; they are labelled RECONSTRUCTED.</li>
            <li>Paper fills are a simulation of this market, not a guarantee of execution, depth or price on any venue.</li>
            <li>Narrative Strength Scores are analytical indicators, not predictions and not investment advice.</li>
          </ul>
        </Doc>

        <Doc id="freshness" code="FRS" title="data freshness · live">
          <p className="mb-2">Store: {indexStoreLabel()}. The engine ticks when the API is read (at most every 15 seconds) and once a day on a schedule; a mark is recorded every minute while it runs.</p>
          <MethodologyLive />
        </Doc>
      </div>
    </div>
  )
}

function Doc({ id, code, title, children }: { id: string; code: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="frame scroll-mt-14">
      <div className="frame-head">
        <b>{code}</b>
        <span>{title}</span>
      </div>
      <div className="p-3">{children}</div>
    </section>
  )
}
