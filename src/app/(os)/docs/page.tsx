import type { Metadata } from 'next'
import Link from 'next/link'

import { PageHead } from '@/components/os/PageHead'
import { SITE, SOURCES, VENUES } from '@/config/site'
import narrativesFile from '@/config/narratives.json'
import { CA_SOON, LINKS, TOKEN, tokenState, tokenTicker, xHandle } from '@/config/token'
import { PACIFICA_MIN_DEPOSIT_USDC } from '@/lib/execution/pacifica/types'
import { PAPER } from '@/lib/execution/paper'
import { INDEX_ADAPTERS } from '@/lib/index-markets/adapters'
import { INDEX_DEFINITIONS } from '@/lib/index-markets/definitions'
import { formatStamp } from '@/lib/format'
import { COMMANDS, NAV } from '@/lib/nav'
import { CLASSIFICATION_NOTES } from '@/lib/narrative-engine/classify'
import { COMPONENT_KEYS, COMPONENT_LABELS, DEFAULT_WEIGHTS, type NarrativeDefinition } from '@/lib/narrative-engine/types'

export const metadata: Metadata = { title: 'System Docs' }

const mapping = narrativesFile as { generatedAt: string; narratives: NarrativeDefinition[] }

const SECTIONS = [
  ['model', 'SCORE MODEL'],
  ['classification', 'CLASSIFICATION'],
  ['data', 'DATA SOURCES'],
  ['mapping', 'NARRATIVE MAPPING'],
  ['forge', 'INDEX FORGE'],
  ['indexmarkets', 'INDEX MARKETS'],
  ['execution', 'EXECUTION'],
  ['agent', 'AI QUANT AGENT'],
  ['token', 'TOKEN'],
  ['commands', 'COMMANDS'],
  ['integrations', 'INTEGRATIONS'],
  ['honesty', 'WHAT IS NOT HERE'],
] as const

const FORMULAS: Record<(typeof COMPONENT_KEYS)[number], string> = {
  momentum: 'raw = 0.6 × r24h + 0.4 × (r7d ÷ 3), cap-weighted over the basket, minus half the same figure for the whole universe. value = 50 + 50 × tanh(raw ÷ 6).',
  volume: 'With a stored reading at least an hour old: raw = log2(24h volume now ÷ 24h volume then). Before one exists: raw = log2(turnover ÷ universe median turnover), turnover = 24h volume ÷ market cap. value = 50 + 50 × tanh(raw ÷ 1.5).',
  activity: 'raw = log2((perp volume 24h ÷ open interest) ÷ the venue median of the same ratio) over the basket\'s Pacifica markets. value = 50 + 50 × tanh(raw ÷ 1.5). Not scored when no asset has a perpetual market.',
  attention: 'value = 20 + 240 × (share of the basket\'s assets in CoinGecko\'s trending search list) + 25 when the category itself is trending, clamped to 0–100.',
  flow: 'raw = Σ (TVL now − TVL 24h ago) ÷ Σ TVL 24h ago, in %, over the basket\'s DefiLlama protocols (all versions summed; exchange and chain categories excluded) plus the chain itself for a network token. value = 50 + 50 × tanh(raw ÷ 3). Not scored when nothing in the basket reports value locked; TVL is chain state priced in USD, so the change includes the price move of the locked assets.',
  correlation: 'Mean pairwise Pearson correlation of hourly log returns over 7 days among the assets, −1..1 mapped to 0–100 with negatives at 0.',
}

export default function Page() {
  return (
    <div className="p-3 sm:p-4" data-testid="docs">
      <PageHead code="10" title="SYSTEM DOCS" sub={`${SITE.name} v${SITE.version} · how the numbers are made, where they come from, and what the system does not do.`} />
      <nav aria-label="Sections" className="mb-4 flex flex-wrap gap-1">
        {SECTIONS.filter(([id]) => id !== 'token' || tokenState() !== 'none').map(([id, label]) => (
          <a key={id} href={`#${id}`} className="tag hover:text-ph">
            {label}
          </a>
        ))}
      </nav>
      <div className="space-y-4 text-[0.72rem] leading-relaxed text-dim">
        <Doc id="model" code="MDL" title="score model">
          <p>
            <span className="text-ink">Narrative Strength Score = Σ weight × component</span> over the components that have data, with the weights renormalised to 100. Every component is a measured quantity mapped to 0–100 (50 is neutral). The score describes attention and capital at the data timestamp; it is an analytical indicator, not a prediction.
          </p>
          <table className="tbl mt-3 w-full">
            <thead>
              <tr>
                <th className="text-left">component</th>
                <th className="r">default weight</th>
                <th className="text-left">formula</th>
              </tr>
            </thead>
            <tbody>
              {COMPONENT_KEYS.map((k) => (
                <tr key={k}>
                  <td className="whitespace-nowrap text-ink">{COMPONENT_LABELS[k]}</td>
                  <td className="r num">{DEFAULT_WEIGHTS[k]}%</td>
                  <td className="min-w-[20rem] whitespace-normal">{FORMULAS[k]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2">
            A component without a source (no perpetual market, trending unavailable) is not scored and its weight goes to the others; the transparency table on every narrative screen prints the applied weights, the raw figures and the notes. Weights are yours to change in{' '}
            <Link href="/settings#weights" className="text-ph hover:underline">
              Settings
            </Link>
            ; they travel as <code>?w=</code> so the server scores exactly what you asked. Cap-weighted 7-day hourly indices (base 100 at the first common point) give volatility, drawdown and the correlation matrix.
          </p>
        </Doc>

        <Doc id="classification" code="CLS" title="classification">
          <ul className="space-y-1">
            {(Object.keys(CLASSIFICATION_NOTES) as (keyof typeof CLASSIFICATION_NOTES)[]).map((k) => (
              <li key={k} className="grid gap-1 sm:grid-cols-[9rem_1fr]">
                <span className="text-ink">{k}</span>
                <span>{CLASSIFICATION_NOTES[k]}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2">Direction comes from the stored score history (a change of two points or more against the reading from about a day earlier) when it exists, and from the price horizons otherwise: a 24-hour move above the weekly daily pace reads as rising.</p>
        </Doc>

        <Doc id="data" code="SRC" title="data sources and cadence">
          <table className="tbl w-full">
            <thead>
              <tr>
                <th className="text-left">source</th>
                <th className="text-left">what</th>
                <th className="text-left">cadence</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="text-ink">{SOURCES.coingecko.name}</td>
                <td className="min-w-[12rem] whitespace-normal">market rows for the 104-asset universe (price, cap, volume, 1h/24h/7d/30d, 7-day hourly sparkline), category statistics, trending search</td>
                <td className="min-w-[12rem] whitespace-normal">3 min · 15 min · 10 min, cached server-side with stale-while-revalidate; a public key-free call budget, paced</td>
              </tr>
              <tr>
                <td className="text-ink">{SOURCES.defillama.name}</td>
                <td className="min-w-[12rem] whitespace-normal">daily closes for narrative history and index backtests; value locked per protocol and per chain, now and 24 hours ago, for the capital flow component</td>
                <td className="min-w-[12rem] whitespace-normal">1 h per request set · value locked every 30 min, served stale up to 24 h</td>
              </tr>
              <tr>
                <td className="text-ink">{SOURCES.pacifica.name}</td>
                <td className="min-w-[12rem] whitespace-normal">perpetual markets on Solana: specs, marks, funding, open interest, volume; candles, book and trades per market; a price stream</td>
                <td className="min-w-[12rem] whitespace-normal">15 s server list · live websocket in the browser · per-market reads from the browser</td>
              </tr>
              <tr>
                <td className="text-ink">{SOURCES.solana.name}</td>
                <td className="min-w-[12rem] whitespace-normal">slot, epoch, throughput and version of the network</td>
                <td className="min-w-[12rem] whitespace-normal">12 s</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2">
            When a provider cannot be read, the system falls back to a recorded sample dataset and says so with a SAMPLE DATA tag on every affected screen; the recording time is printed. Scores are stored at most once every ten minutes and kept for seven days (the signal history behind score deltas and volume acceleration). The deployment writes them to a private Vercel Blob store when it has one (<code>BLOB_READ_WRITE_TOKEN</code>); in development they persist in <code>.navreos/signals.json</code>; without either, each instance keeps its own ring in memory.
          </p>
        </Doc>

        <Doc id="mapping" code="MAP" title={`narrative mapping · generated ${formatStamp(mapping.generatedAt)}`}>
          <p>Membership comes from CoinGecko categories where a category exists and from a curated list otherwise, ten assets per narrative by market cap, stablecoins and wrapped assets removed. The mapping is regenerated by a script and committed, not computed at request time.</p>
          <table className="tbl mt-2 w-full">
            <thead>
              <tr>
                <th className="text-left">narrative</th>
                <th className="text-left">source</th>
                <th className="text-left">assets (★ has a perpetual market)</th>
              </tr>
            </thead>
            <tbody>
              {mapping.narratives.map((n) => (
                <tr key={n.id}>
                  <td className="whitespace-nowrap text-ink">
                    <Link href={`/radar/${n.id}`} className="hover:text-ph">
                      {n.name}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap">{n.source.kind === 'coingecko-category' ? `category ${n.source.category}` : 'curated'}</td>
                  <td className="min-w-[12rem] whitespace-normal">{n.assets.map((a) => `${a.symbol}${a.perp ? '★' : ''}`).join(' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Doc>

        <Doc id="forge" code="IDX" title="index forge">
          <p>
            An index starts at its base value on the first day every constituent has a close: units = base × weight ÷ price on day 0, value = Σ units × price. Weekly and monthly rebalancing reset the units to the target weights at that day&apos;s value; drift rebalancing does so when any weight is the chosen number of percentage points from target. Statistics: total return, annualised volatility of daily log returns, maximum drawdown, best and worst day. No fees or slippage are modelled. A saved index also prints its buy-and-hold value since the day it was saved. <span className="text-ink">An index is a calculation over public prices, not an instrument anyone can trade.</span>
          </p>
        </Doc>

        <Doc id="indexmarkets" code="IDM" title="index markets · basket perpetuals">
          <p>
            <span className="text-ink">{INDEX_DEFINITIONS.length} index markets</span>, one per narrative: a published basket (constituents, weighting rule, allocation caps, liquidity floor, rebalancing schedule, versioned from a stated date) is the reference of one perpetual, e.g. AIAGENTS-PERP. Index value = Σ units × price, base 1,000; a rebalance values the basket and resets the units to the target weights, which is the same arithmetic as chaining weighted returns. Every composition and rebalance is appended to a ledger with the weights before and after, the prices used, the time it was due, the time it executed and the calculation; nothing recorded is ever rewritten, and history before the engine first ran is reconstructed from daily closes and labelled so.
          </p>
          <p className="mt-2">
            Constituent prices come from Pacifica marks when fresh, else CoinGecko with its timestamp, else a carried last price for at most an hour; the index is marked LIVE, STALE, DEGRADED or HALTED by the weight each kind of price carries, and a halted market accepts reduce-only orders. Funding is the basket-weighted venue funding of the constituents that have a Pacifica market, with the coverage printed; no premium is measured and no rate is invented. Execution: <span className="text-ink">{INDEX_ADAPTERS.paper.label}</span> ({INDEX_ADAPTERS.paper.note.toLowerCase()}) and a declared, unavailable venue adapter, because no Solana venue lists basket perpetuals as of 2026-12-14. The full rules, the catalogue and the live freshness table are on{' '}
            <Link href="/methodology" className="text-ph hover:underline">
              /methodology
            </Link>
            .
          </p>
        </Doc>

        <Doc id="execution" code="EXE" title="execution">
          <p>
            <span className="text-ink">Paper trading (default).</span> A virtual account of {PAPER.startingBalance.toLocaleString('en-US')} USDC in your browser. Market orders fill at the venue&apos;s visible book when it is loaded, else at mark ± {(PAPER.defaultSlippage * 100).toFixed(2)}%; limit orders rest and fill when the mark crosses them. Fees {(PAPER.takerFee * 100).toFixed(2)}% taker / {(PAPER.makerFee * 100).toFixed(2)}% maker, isolated margin, liquidation when the loss eats the margin down to {(PAPER.maintenanceMargin * 100).toFixed(1)}% of notional, funding settled hourly at the venue rate. Paper fills simulate the market; they are not a guarantee of execution.
          </p>
          <p className="mt-2">
            <span className="text-ink">LIVE execution (Pacifica).</span> When the deployment is built with <code>NEXT_PUBLIC_NAVREOS_EXECUTION=pacifica</code> the order ticket offers a PAPER / LIVE switch. In LIVE the ticket, the positions, the open orders, the fills, the funding payments and the balance sheet are {VENUES.pacifica.name}&apos;s own figures for the connected wallet, read by address every 15 seconds. A request (market order, limit order, cancel, cancel all, leverage) is a text message: compact JSON with the keys sorted at every level, carrying a timestamp, a 30-second expiry window, the operation type and the fields of the order. The review dialog prints that exact text, the estimated fill, fee, margin and liquidation, then asks the wallet to sign it with Ed25519 through <code>solana:signMessage</code>; the signed text is posted to the venue&apos;s public API next to the base58 signature. Nothing is sent without the wallet&apos;s approval dialog, and the venue&apos;s own refusal is printed verbatim when it refuses.
          </p>
          <p className="mt-2">
            The format was verified against the live venue on 2026-12-14 with a throwaway key: every operation passed signature verification and was then refused because that account had never deposited, and a tampered body was refused at verification (<code>pnpm verify:pacifica</code> repeats this check). A wallet is registered with Pacifica by its first deposit of at least {PACIFICA_MIN_DEPOSIT_USDC} USDC on app.pacifica.fi; until then the ticket says so and sends nothing. Leveraged positions can lose all of their margin; Pacifica&apos;s maintenance margin is half the initial margin at the market maximum, and the venue reports the real liquidation price once a position is open.
          </p>
        </Doc>

        <Doc id="agent" code="AGT" title="ai quant agent">
          <p>
            The agent reasons only from a text rendering of the current snapshot (scores, components, horizons, correlation, venue list) stamped with the data time; it is told that anything outside that block is unknown to it, starts every answer with DATA AS OF, and never gives a prediction or a recommendation. With <code>ANTHROPIC_API_KEY</code> it answers through Claude on the Anthropic API. On Vercel without a key it answers through the Vercel AI Gateway with the deployment&apos;s own identity token (no key is stored anywhere), and the day&apos;s spend is read back from the gateway&apos;s ledger before every answer: when the daily cap is reached, or the ledger cannot be read, the agent pauses to LIMITED ANALYSIS MODE, a deterministic answerer for a fixed set of question shapes (analyze, compare, weakening, market structure, score, funding, help). Every answer prints which engine produced it.
          </p>
        </Doc>

        {tokenState() !== 'none' && (
          <Doc id="token" code="TKN" title="token">
            <p>
              <span className="text-ink">{tokenTicker()}</span> is the project token on Solana mainnet. Contract address:{' '}
              <span className={TOKEN.address ? 'num text-ph' : 'text-amber'} data-testid="docs-token-ca">
                {TOKEN.address ?? CA_SOON}
              </span>
              . {TOKEN.address ? 'The address is published on the landing page with the facts read from the chain next to it.' : 'No address is published yet; when it is, it appears on the landing page first. Until then, no address circulating under this name is ours.'}
              {LINKS.x && (
                <>
                  {' '}
                  The only official X account is{' '}
                  <a href={LINKS.x} target="_blank" rel="noreferrer" className="text-ph hover:underline" data-testid="docs-x">
                    {xHandle(LINKS.x) ?? LINKS.x}
                  </a>
                  ; the address is posted there and here at the same time, nowhere else first. The account list lives in <code>config/links.json</code>; an entry that is not an https address is treated as absent.
                </>
              )}
            </p>
            <p className="mt-2">
              The record lives in <code>config/token.json</code> and is written only by <code>pnpm token:ca &lt;mint&gt;</code>, which reads the mint from Solana mainnet first: token program, decimals, supply, mint and freeze authority, and the on-chain name and symbol when the mint carries metadata. The symbol must match {tokenTicker()} or the script writes nothing. Nothing about allocation, taxes or utility is ever written, because the chain does not say it. <code>--check</code> reads and reports without writing; <code>--deploy</code> publishes the site afterwards and reads the live page back.
            </p>
          </Doc>
        )}

        <Doc id="commands" code="CMD" title="commands and keys">
          <p>
            Press <kbd>/</kbd> anywhere in the terminal (or <kbd>Ctrl</kbd>+<kbd>K</kbd>) to open the command palette. <kbd>Esc</kbd> closes it, skips the boot sequence, and closes dialogs.
          </p>
          <table className="tbl mt-2 w-full">
            <tbody>
              {COMMANDS.map((c) => (
                <tr key={c.name}>
                  <td className="whitespace-nowrap text-ink">
                    {c.name} <span className="text-mute">{c.argHint ?? ''}</span>
                  </td>
                  <td className="min-w-[12rem] whitespace-normal">{c.description}</td>
                  <td className="num text-mute">{c.to(c.argHint ? 'example' : '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2">
            Sections: {NAV.map((n) => `${n.code} ${n.label}`).join(' · ')}.
          </p>
        </Doc>

        <Doc id="integrations" code="INT" title="integrations that need credentials">
          <table className="tbl w-full">
            <thead>
              <tr>
                <th className="text-left">variable</th>
                <th className="text-left">unlocks</th>
                <th className="text-left">without it</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="num text-ink">ANTHROPIC_API_KEY</td>
                <td className="min-w-[12rem] whitespace-normal">free-form answers from Claude in the AI Quant Agent through the Anthropic API (model NAVREOS_AI_MODEL, cap NAVREOS_AI_DAILY_CAP_USD)</td>
                <td className="min-w-[12rem] whitespace-normal">on Vercel: the Vercel AI Gateway with the deployment&apos;s identity token (NAVREOS_AI_GATEWAY=0 turns it off); elsewhere LIMITED ANALYSIS MODE</td>
              </tr>
              <tr>
                <td className="num text-ink">COINGECKO_API_KEY</td>
                <td className="min-w-[12rem] whitespace-normal">a larger market-data call budget (demo or pro plan via COINGECKO_API_PLAN)</td>
                <td className="min-w-[12rem] whitespace-normal">the public endpoint, paced to its limit; sample data on failure</td>
              </tr>
              <tr>
                <td className="num text-ink">SOLANA_RPC_URL</td>
                <td className="min-w-[12rem] whitespace-normal">a private RPC for the network status line</td>
                <td className="min-w-[12rem] whitespace-normal">a public RPC</td>
              </tr>
              <tr>
                <td className="num text-ink">NEXT_PUBLIC_NAVREOS_EXECUTION=pacifica</td>
                <td className="min-w-[12rem] whitespace-normal">the LIVE switch in the order ticket: wallet-signed orders on Pacifica and the account read by address (set at build time; on for the production deployment)</td>
                <td className="min-w-[12rem] whitespace-normal">paper trading only</td>
              </tr>
              <tr>
                <td className="num text-ink">BLOB_READ_WRITE_TOKEN</td>
                <td className="min-w-[12rem] whitespace-normal">the signal history in a private Vercel Blob store, durable across instances and deployments (set on the production deployment)</td>
                <td className="min-w-[12rem] whitespace-normal">a file in development, per-instance memory elsewhere</td>
              </tr>
            </tbody>
          </table>
        </Doc>

        <Doc id="honesty" code="NOT" title="what is not here">
          <ul className="list-disc space-y-1 pl-4">
            <li>No prediction. Scores and classifications describe the present reading.</li>
            <li>No exchange netflows or bridge transfers; capital flow is the change in value locked read from DefiLlama, and a basket with nothing locked is not scored on it.</li>
            <li>No custody: the LIVE adapter signs requests in your wallet and posts them to Pacifica; deposits and withdrawals happen on the venue itself.</li>
            <li>No token facts that were not read from the chain; before an address is published the record says CA: Soon and nothing more.</li>
            <li>No fabricated live data: when a source fails the screen shows the recorded sample and the SAMPLE DATA tag.</li>
            <li>No server-side keys in the browser; the agent, the market data and the RPC run through server routes.</li>
            <li>No tradable on-chain index products yet: the Index Forge is analytical and the Index Markets execute on the paper adapter until a Solana venue lists baskets; nothing is called executed without a confirmed transaction, and no transaction hash is ever invented.</li>
            <li>No order leaves the browser in paper mode; in live mode nothing is sent without the wallet&apos;s approval of the exact message.</li>
          </ul>
          <p className="mt-2">{SITE.philosophy}</p>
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
