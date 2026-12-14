# NavreOS

**DECODE THE NARRATIVE. TRADE THE MOMENTUM.**

An intelligence operating system for markets that move on narratives. NavreOS discovers market narratives, measures their strength with a transparent 0–100 score, analyses momentum, capital flow, correlation and volatility, constructs thematic indices and opens a perpetual trading terminal on Solana. Everything in the interface is computed from public data at request time; nothing is simulated unless it is labelled.

## Run it

Requirements: Node 22.12 or later, pnpm 9.

```bash
pnpm install
cp .env.example .env.local   # optional: every variable is optional
pnpm dev                     # http://localhost:38400
```

Production:

```bash
pnpm build
pnpm start                   # http://localhost:38410
```

Checks:

```bash
pnpm check     # typecheck + lint + unit tests (vitest)
pnpm verify    # check + production build
pnpm flow      # browser journey through the running dev server (headless Chrome)
pnpm shot      # screenshots of a route list (SHOT_PAGES, SHOT_WIDTHS, SHOT_OUT)
```

## Deploy

The site is served from Vercel at https://www.narveos.fun, the domain bought for it (project `navreos`, team flow3515; `narveos.fun` and the `narveos.vercel.app` alias redirect there with a 308; `navreos.fun` / `www.navreos.fun` are attached for the day that name is registered, which it is not yet). `vercel.json` pins the Next preset, a frozen install and two build-time values: the public origin and `NEXT_PUBLIC_NAVREOS_EXECUTION=pacifica`, which switches the LIVE Pacifica adapter on. The production deployment also carries a private Vercel Blob store (`BLOB_READ_WRITE_TOKEN`, injected by Vercel) for the signal history and answers the agent through the Vercel AI Gateway with its own identity token. No secret is typed anywhere: the data providers are key-free. `.vercelignore` keeps screenshots, tests and local state out of the upload.

```bash
pnpm ship                 # pnpm check, lockfile check, vercel deploy --prod, then reads the live site back
pnpm ship --verify        # read the live site back without publishing
pnpm ship --flow          # ... and run the browser journey against it
```

## Token

`$NAVRE` is the project token on Solana. Its record is `config/token.json`; the landing page, the footer, the sidebar, `/docs#token` and `/api/health` all read it. Until a contract address is published the record says **CA: Soon** and nothing else is claimed. To publish the address once the mint exists:

```bash
pnpm token:ca <mint> --check      # read the mint from Solana mainnet and report; write nothing
pnpm token:ca <mint>              # write the address plus program, decimals, supply and authorities as read
pnpm token:ca <mint> --deploy     # the same, then pnpm ship and confirm the live page shows it
pnpm token:ca --soon              # back to CA: Soon;  pnpm token:ca --clear  says nothing about a token
```

The script refuses anything that is not a token mint on mainnet and refuses a mint whose on-chain symbol is not NAVRE (`--symbol=XYZ` changes the expectation, `--force` keeps the record's symbol). Nothing about allocation, taxes or utility is ever written, because the chain does not say it.

The official accounts live in `config/links.json` (X: https://x.com/NavreOS; the Telegram, Discord and GitHub slots are empty). The landing nav, the footer, the token record, the terminal sidebar, `/docs#token`, the page metadata (`twitter:site`) and `/api/health` read that file; an entry that is not an https address is treated as absent, and nothing is shown for it.

## What is inside

| Route | Screen |
| --- | --- |
| `/` | Cinematic boot sequence (once per session, skippable, never for reduced-motion visitors), then the landing: hero, intelligence layer, the index markets board, fourteen narratives, the four-step workflow, the perp terminal preview and the final call to action |
| `/terminal` | Quant Terminal OS overview: eight panels (market overview, radar, top signals, momentum, capital flow, correlation, perpetual markets, system logs), each can be hidden or maximised |
| `/radar` | Narrative Radar: the fourteen narratives scored and classified, the live scan, filters, list or grid, compare selection |
| `/radar/[id]` | Narrative detail: score transparency table with the printed formula, 7-day hourly index, daily index over 90/180/365 days, constituents, correlated narratives, stored readings, agent explanation |
| `/radar/compare?ids=a,b` | Side-by-side comparison of two to four narratives, overlay chart, pairwise correlation |
| `/quant` | Quant Engine: momentum analyzer, capital flow monitor (24h change in value locked, DefiLlama), interactive correlation matrix, volatility monitor |
| `/forge` | Index Forge: choose a narrative or a custom basket, weights (equal, cap, custom), rebalancing rule, backtest on daily closes, save to the browser |
| `/markets` | Index Markets explorer: the fourteen basket perpetuals (one per narrative) with index mark, 24h, basket volume, assets, narrative strength, funding, venue open interest; search, category filters, sorting, stars |
| `/markets/[market]` | Index market detail: head figures, index candles (1m–1w, engine-recorded plus provider-derived history, labelled), collateral-first order ticket on the paper adapter with the venue adapter declared unavailable, composition with price sources, rebalance history with the arithmetic, funding history and legs, statistics, replication sheet, index paper account |
| `/methodology` | Index methodology: calculation, weighting and caps, eligibility, rebalancing, price sources and freshness rules, candles, funding, contract terms, the catalogue, execution status and venue research, risk disclosures, live data freshness |
| `/perps?m=SOL` | Perp Terminal: market list, candles, order book, trades, funding, order ticket with a PAPER / LIVE switch, positions, orders, history, funding payments, account (the paper account, or the connected wallet's Pacifica account read by address) |
| `/agent` | AI Quant Agent: grounded in the current snapshot; Claude through the Anthropic API or the Vercel AI Gateway, LIMITED ANALYSIS MODE without either |
| `/watchlist` | Markets you follow, streamed marks and funding, plus the index perpetuals you starred |
| `/settings` | Score weights (travel as `?w=` so the server scores exactly what you asked), CRT overlay, refresh cadence, wallet, paper account reset, health |
| `/docs` | System documentation: score model, classification, data sources, narrative mapping, index forge, execution, agent, token, commands, integrations, what is not here |

Press `/` anywhere in the terminal for the command palette: `/radar`, `/markets ai agents`, `/perps sol`, `/methodology`, `/indices`, `/quant`, `/compare defi,memecoins`, `/portfolio`, `/agent <question>`, `/watchlist`, `/overview`, `/settings`, `/token`, `/help`, `/home`.

## Index markets

ONE NARRATIVE. MULTIPLE ASSETS. ONE POSITION. Each of the fourteen narratives is a published basket, and each basket is the reference of one perpetual market (`AIAGENTS-PERP`, `DEFI-PERP`, …). The engine lives in `src/lib/index-markets/`:

| Module | What it does |
| --- | --- |
| `types.ts` | zod models: methodology (version, effective date, base 1,000, weighting, constituents, caps, liquidity floor, schedule), contract terms, compositions, rebalance events, funding readings, candles |
| `definitions.ts` | the fourteen indices and their contract terms (10x, or 5x for MEME, NEW CHAINS and TOKENIZED ASSETS; maintenance = half the initial margin at max leverage) |
| `weights.ts` | equal / market-cap / volume / custom weights, normalisation to 100%, eligibility with reasons, min/max allocation by iterative redistribution |
| `engine.ts` | units = value × weight ÷ price; value = Σ units × price (the chain-linked weighted-return formula); rebalances with before/after/prices/details; schedules on UTC boundaries; threshold drift; replay of recorded compositions; reconstruction from daily closes |
| `quotes.ts` | one validated price per constituent: Pacifica mark (≤ 2 min) → CoinGecko (≤ 20 min, stale after 5) → carried last price (≤ 60 min); index freshness LIVE / STALE / DEGRADED / HALTED by weight |
| `candles.ts` | OHLC rings per interval from one mark a minute; derived candles from provider closes; merge rules; 24h statistics |
| `funding.ts` | hourly rate = Σ weight × Pacifica funding over covered constituents, coverage, cap; no premium is measured |
| `risk.ts` | volatility, drawdown, concentration; position notional, unrealised PnL, margin ratio, maintenance, liquidation estimate |
| `store.ts` | persistence: ledger (compositions and rebalances, append-only, written on events), funding (hourly readings, a week) and series (candle rings, flushed every 15 min) in the private Blob store / `.navreos/` / memory; a sample dataset is never written |
| `service.ts` | the runtime: a tick at most every 15 s (lazy on API reads, plus the daily cron) quotes, values, rebalances, records marks and funding, persists; the first tick reconstructs the history of markets without a ledger, four at a time, storing each as it lands; provider 15-minute closes feed the 24h statistics off the request path; two runtimes, live and sample |
| `adapters.ts` | execution adapters: paper (available) and venue (declared, unavailable: no Solana venue lists basket perpetuals as of 2026-12-14) |

Routes: `GET /api/index-markets`, `/api/index-markets/[market]`, `/api/index-markets/[market]/candles?interval=`, `/api/index-markets/[market]/funding`, `/api/index-markets/tick` (cron; bearer `CRON_SECRET` when set), and `/api/solana?address=` for wallet SOL/USDC balances. Every route is rate-limited per address. The browser store `navreos:index-paper:v1` holds the index paper account (10,000 virtual USDC), separate from the single-asset paper account; the paper engine (`src/lib/execution/paper.ts`) takes each market's own contract terms and halt flag through its marks.

What the engine never does: fabricate a price (a provider price older than an hour is used but counted as aged, refused after a day; a missing constituent is carried for an hour at most, then the index halts), invent a funding rate (no venue coverage means no rate), rewrite a recorded composition, simulate an on-chain execution or a transaction hash, or let the browser decide a fill or a liquidation.

## Data

All sources are public and key-free; a key only widens a call budget.

| Source | Used for | Cadence |
| --- | --- | --- |
| CoinGecko public API | market rows for the 121-asset universe (price, cap, volume, 1h/24h/7d/30d, 7-day hourly sparkline), category statistics, trending search | 3 min, 15 min, 10 min; cached server-side with stale-while-revalidate; paced to the public limit |
| DefiLlama | daily closes for narrative history and index backtests; value locked per protocol (`/protocols`) and per chain (`/v2/chains`, `/v2/historicalChainTvl`) now and 24 h ago | 1 h; value locked 30 min, served stale up to 24 h |
| Pacifica (perpetuals on Solana) | market specs, marks, funding, open interest, volume; candles, book and trades per market; a websocket price stream in the browser | 15 s server list, live stream |
| Solana JSON-RPC | slot, epoch, throughput and version in the top bar | 12 s |

If a source fails and nothing is cached, the server answers with a committed sample dataset and every screen prints SAMPLE. Snapshots carry the data timestamp and every source's status.

The narrative mapping (`src/config/narratives.json`) is generated by `pnpm curate:narratives` from CoinGecko categories where one exists and from a curated list otherwise, ten assets per narrative by market cap with stablecoins and wrapped assets removed. It is committed, not computed at request time.

## The score

Narrative Strength Score = Σ weight × component over the components that have data, weights renormalised to 100. Every component is a measured quantity mapped to 0–100 where 50 is neutral.

| Component | Default weight | Measurement |
| --- | --- | --- |
| Market momentum | 25 | 0.6 × 24h return + 0.4 × (7d return ÷ 3), cap-weighted, minus half the universe figure, through tanh(x ÷ 6) |
| Volume acceleration | 20 | log2(24h volume now ÷ 24h volume at a stored reading at least an hour old); before a reading exists, log2(turnover ÷ universe median turnover) |
| Venue activity | 20 | log2((perp volume 24h ÷ open interest) ÷ the venue median of the same ratio) over the basket's Pacifica markets |
| Social attention | 15 | 20 + 240 × share of the basket's assets in CoinGecko's trending list, + 25 when the category itself is trending |
| Capital flow | 10 | Σ (TVL now − TVL 24h ago) ÷ Σ TVL 24h ago in %, over the basket's DefiLlama protocols (versions summed; exchange and chain categories excluded) plus the chain itself for a network token, through tanh(x ÷ 3). Not scored for a basket where nothing reports value locked; the price-volume balance is shown next to it for context, unscored |
| Asset correlation | 10 | mean pairwise Pearson correlation of hourly log returns over 7 days, negatives at 0 |

Classification: STRONG (score ≥ 70, 24h not worse than −3%), ACCELERATING (≥ 55 and rising faster than its weekly pace), EMERGING (positive or flat direction below the strong band), WEAKENING (negative direction or a falling score), DECLINING (score < 35 with a negative direction, or a sharp 24h fall inside a negative week). Direction comes from the stored score history when it exists and from the price horizons otherwise.

A component without a source (no perpetual market, trending unavailable, no value locked) is not scored and its weight goes to the others. The transparency table on every narrative screen prints the applied weights, the raw figures and the notes, and the formula line shows the exact arithmetic.

## Execution

The Perp Terminal runs through an execution adapter (`src/lib/execution/adapter.ts`).

- **paper** (default): a virtual account of 10,000 USDC in the visitor's browser. Market orders fill at the mark plus 0.05% slippage, or at the price walked through the live book when one is loaded; limit orders rest and fill as makers when the mark crosses. Taker fee 0.05%, maker 0.02%, maintenance margin 2.5%, isolated margin, hourly funding at the venue rate, liquidation at the estimate. Nothing is sent anywhere.
- **live (Pacifica)**: offered when the build sets `NEXT_PUBLIC_NAVREOS_EXECUTION=pacifica` (the production deployment does). The ticket gets a PAPER / LIVE switch; in LIVE the account, positions, open orders, fills, funding payments and balance sheet are Pacifica's own figures for the connected wallet, read by address every 15 s. Market orders, limit orders, cancels and leverage changes are planned (`src/lib/execution/pacifica/plan.ts`, pure and unit-tested: lot, tick, min/max notional, reduce-only, available-to-spend, leverage limits), shown in a review dialog with the exact text the wallet signs, signed through `solana:signMessage` and posted to Pacifica's public API with the base58 signature. The venue's refusal is printed verbatim. The format was verified against the live venue on 2026-12-14 with a throwaway key (every operation passes signature verification and is refused as unregistered; a tampered body is refused at verification): `pnpm verify:pacifica` repeats that proof. A wallet is registered by its first deposit (10 USDC minimum) on app.pacifica.fi; the ticket says so and sends nothing before that.

The wallet connects through the Wallet Standard, so any Solana wallet that registers itself (Phantom, Solflare, Backpack and others) appears without a per-wallet adapter.

## AI Quant Agent

Set `ANTHROPIC_API_KEY` and the agent answers through Claude on the Anthropic API with a system prompt that contains the snapshot it is allowed to reason from: scores, components, horizons, correlation, value locked, venue list. On Vercel without a key it answers through the Vercel AI Gateway with the deployment's own OIDC token (no key stored anywhere; `NAVREOS_AI_GATEWAY=0` turns it off), and the day's spend is read back from the gateway's credit ledger before every answer: at the cap, or when the ledger cannot be read, the agent pauses to limited mode. Every answer carries the data timestamp. Without either path the agent runs in LIMITED ANALYSIS MODE: a deterministic analyst that answers a fixed set of question shapes (analyze X, compare A and B, which are weakening, market structure, funding, explain the score) from the same snapshot. It never invents a figure in either mode. A daily spending cap (`NAVREOS_AI_DAILY_CAP_USD`) and a per-IP rate limit protect the key.

## Integrations that need credentials

| Variable | Unlocks | Without it |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | free-form answers from Claude on the Anthropic API | the Vercel AI Gateway on Vercel; LIMITED ANALYSIS MODE elsewhere |
| `COINGECKO_API_KEY` (+ `COINGECKO_API_PLAN`) | a larger market-data call budget | the public endpoint, paced; sample data on failure |
| `SOLANA_RPC_URL` | a private RPC for the network status line | a public RPC |
| `NEXT_PUBLIC_NAVREOS_EXECUTION=pacifica` (build time) | the LIVE switch: wallet-signed orders on Pacifica, account read by address | paper trading only |
| `NAVREOS_AI_GATEWAY=0` (Vercel) | turns the gateway path off | the gateway answers when no key is set |
| `BLOB_READ_WRITE_TOKEN` (Vercel Blob) | the 7-day signal history, the index-markets ledger (compositions, rebalances), funding readings and the index candle rings in a private store, durable across instances and deployments | a file under `.navreos/` in development, per-instance memory elsewhere |
| `CRON_SECRET` | protects the daily index-engine job: the bearer token `GET /api/index-markets/tick` must carry (Vercel sends it with the cron) | the job answers anyone; a call only advances the engine |

No secret is ever sent to the browser; every provider call runs in route handlers under `src/app/api`.

## Structure

```
src/app            routes: landing, (os) workspaces, api handlers
src/components     agent, animations (boot, CRT, motion), charts, forge, landing, layout (OS shell, palette), markets, os, quant, radar, ui
src/lib            ai, execution (paper engine, adapter, pacifica: signing, plan, api, account), index-engine, market-data (coingecko, defillama incl. value locked, pacifica, solana, snapshot), narrative-engine (scoring, weights, classify, correlation), server (cache, signal store: blob/file/memory, gateway budget), solana (base58, wallet)
src/stores         zustand stores (settings, paper, indices, execution mode) persisted in the browser
src/config         site identity, token record reader, narratives.json
config             token.json (written by pnpm token:ca), links.json
src/data/sample    the labelled fallback dataset
tests              vitest: scoring (incl. measured flow), classification, weights, index engine, paper engine, pacifica signing and plans, palette, base58, format, limited agent; tests/live: the venue proof (pnpm verify:pacifica)
scripts            brand assets, screenshots, browser journey (with a stub wallet for the LIVE checks), narrative curation, sample recording, token:ca, ship
```

## What NavreOS does not do

It does not predict. Scores describe attention and capital at the data timestamp. It does not hold funds: live orders are signed in your wallet and posted to Pacifica, deposits and withdrawals happen on the venue. It does not send a request without a wallet's approval of the exact text, and does not show a figure it did not compute from a named source. It does not state a token fact the chain did not answer. Perpetual futures are leveraged instruments: a position can lose all of its margin.
