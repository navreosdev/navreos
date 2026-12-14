// Builds src/config/narratives.json: the asset-to-narrative mapping NAVREOS scores.
//
//   node scripts/curate-narratives.mjs
//
// Each narrative is either a CoinGecko category (its largest coins by market capitalisation) or a fixed list of
// CoinGecko ids. The script validates every id against /coins/markets, drops stablecoins, wrapped and staked
// derivatives, and marks the assets that have a perpetual market on Pacifica (Solana). CoinGecko's public API
// allows roughly ten calls a minute from one address, so calls are paced and 429s are waited out.
import fs from 'node:fs'

const CG = 'https://api.coingecko.com/api/v3'
const KEY = process.env.COINGECKO_API_KEY || ''
const PACE_MS = 3200
const PER_NARRATIVE = 10

const DEFINITIONS = [
  { id: 'ai-agents', name: 'AI AGENTS', category: 'ai-agents', description: 'Autonomous agents that trade, post, build and coordinate on their own tokens.' },
  { id: 'ai-infrastructure', name: 'AI INFRASTRUCTURE', category: 'artificial-intelligence', exclude: ['ai-agents'], description: 'Networks that train, serve, verify or pay for machine intelligence.' },
  { id: 'depin', name: 'DEPIN', category: 'depin', description: 'Decentralised physical infrastructure: wireless, sensors, storage, energy and mapping.' },
  { id: 'memecoins', name: 'MEMECOINS', category: 'meme-token', description: 'Attention assets. Culture priced in real time.' },
  { id: 'rwa', name: 'REAL WORLD ASSETS', category: 'real-world-assets-rwa', description: 'Credit, treasuries, property and commodities brought on-chain.' },
  { id: 'solana-ecosystem', name: 'SOLANA ECOSYSTEM', ids: ['solana', 'jupiter-exchange-solana', 'raydium', 'pump-fun', 'bonk', 'jito-governance-token', 'pyth-network', 'drift-protocol', 'kamino', 'dogwifcoin', 'official-trump', 'pudgy-penguins', 'helium', 'marinade', 'wormhole', 'meteora', 'orca', 'jupiter-perpetuals-liquidity-provider-token'], description: 'Assets native to Solana: the chain, its DeFi, its memes and its infrastructure.' },
  { id: 'defi', name: 'DEFI', category: 'decentralized-finance-defi', description: 'Exchanges, lending, perpetuals and the protocols that route capital.' },
  { id: 'privacy', name: 'PRIVACY', category: 'privacy-coins', description: 'Shielded transfers, confidential computation and private settlement.' },
  { id: 'gaming', name: 'GAMING', category: 'gaming', description: 'Games, game chains and the economies inside them.' },
  { id: 'new-chains', name: 'NEW CHAINS', ids: ['monad', 'sui', 'aptos', 'sei-network', 'berachain-bera', 'plasma', 'megaeth', 'doublezero', 'initia', 'movement', 'sonic-3', 'abstract', 'hyperliquid', 'mantra-dao', 'story-2'], description: 'Layer-1 networks that launched or relaunched recently and still trade on their listing narrative.' },
  { id: 'decentralized-compute', name: 'DECENTRALIZED COMPUTING', ids: ['render-token', 'akash-network', 'io-net', 'nosana', 'bittensor', 'aethir', 'golem', 'grass', 'internet-computer', 'oasis-network', 'the-graph', 'livepeer', 'filecoin', 'arweave'], description: 'GPU, storage, bandwidth and inference sold by machines, paid in tokens.' },
  { id: 'oracles', name: 'ORACLES', category: 'oracle', omit: ['wink', 'iexec-rlc', 'pha'], description: 'Price feeds and data networks that settle everything else.' },
  { id: 'layer-2', name: 'LAYER 2', category: 'layer-2', omit: ['okb', 'derive', 'prometeus'], description: 'Rollups and scaling networks that settle to a base chain.' },
  { id: 'tokenized-assets', name: 'TOKENIZED ASSETS', category: 'tokenized-products', description: 'Gold, stocks, funds and treasuries as on-chain tokens.' },
]

const SKIP_ID = /(usd|usdt|usdc|dai$|stable|wrapped|staked|bridged|-peg|binance-peg|^weth|^wbtc|^steth|restak|^ethena-staked)/i
const SKIP_SYMBOL = /^(usdy|usat|thbill|m|usdt|usdc|usde|dai|fdusd|pyusd|usd1|usds|usdg|tusd|wsol|weth|wbtc|cbbtc|wbnb|btcb|steth|wsteth|reth|cbeth|weeth|rseth|ezeth|susde|usdtb|xaut|paxg|buidl|ousg)$/i
const PERP_ALIAS = { kBONK: 'BONK', kPEPE: 'PEPE', kSHIB: 'SHIB', kFLOKI: 'FLOKI', kNEIRO: 'NEIRO', kDOGS: 'DOGS', kLUNC: 'LUNC' }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let last = 0

async function cg(path) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const gap = PACE_MS - (Date.now() - last)
    if (gap > 0) await sleep(gap)
    last = Date.now()
    const res = await fetch(`${CG}${path}`, { headers: { accept: 'application/json', 'user-agent': 'navreos-curate', ...(KEY ? { 'x-cg-demo-api-key': KEY } : {}) } })
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after') || 60) * 1000
      console.log(`  429, waiting ${wait / 1000}s`)
      await sleep(wait + 1000)
      continue
    }
    if (!res.ok) throw new Error(`${path} answered ${res.status}`)
    return res.json()
  }
  throw new Error(`${path}: rate limited five times`)
}

function clean(rows, exclude) {
  return rows
    .filter((r) => r.market_cap && r.market_cap > 0 && r.total_volume > 0)
    .filter((r) => !SKIP_ID.test(r.id) && !SKIP_SYMBOL.test(r.symbol) && /^[A-Za-z0-9_.-]+$/.test(String(r.symbol)))
    .filter((r) => !exclude.has(r.id))
    .map((r) => ({ id: r.id, symbol: String(r.symbol).toUpperCase(), name: r.name, image: r.image, marketCapRank: r.market_cap_rank ?? null }))
}

async function main() {
  const info = await fetch('https://api.pacifica.fi/api/v1/info').then((r) => r.json())
  const perps = new Map()
  for (const row of info.data) {
    if (row.instrument_type !== 'perpetual' || row.execution_modes?.length !== 1) continue
    const base = PERP_ALIAS[row.symbol] ?? row.symbol
    perps.set(base.toUpperCase(), row.symbol)
  }
  console.log(`Pacifica crypto perpetuals: ${perps.size}`)

  const out = []
  const byCategory = new Map()
  for (const def of DEFINITIONS.filter((d) => d.category)) {
    console.log(`category ${def.category}`)
    const rows = await cg(`/coins/markets?vs_currency=usd&category=${def.category}&order=market_cap_desc&per_page=40&page=1`)
    byCategory.set(def.id, rows)
  }
  const idLists = DEFINITIONS.filter((d) => d.ids).flatMap((d) => d.ids)
  console.log(`ids ${idLists.length}`)
  const idRows = await cg(`/coins/markets?vs_currency=usd&ids=${idLists.join(',')}&order=market_cap_desc&per_page=250&page=1`)
  const idRowsById = new Map(idRows.map((r) => [r.id, r]))

  for (const def of DEFINITIONS) {
    const exclude = new Set()
    for (const ex of def.exclude ?? []) for (const r of byCategory.get(ex) ?? []) exclude.add(r.id)
    for (const id of def.omit ?? []) exclude.add(id)
    let rows
    if (def.category) rows = clean(byCategory.get(def.id) ?? [], exclude)
    else {
      const missing = def.ids.filter((id) => !idRowsById.has(id))
      if (missing.length) console.log(`  ${def.id}: unknown ids dropped: ${missing.join(', ')}`)
      rows = clean(def.ids.map((id) => idRowsById.get(id)).filter(Boolean), exclude)
    }
    const assets = rows.slice(0, PER_NARRATIVE).map((a) => ({ ...a, perp: perps.get(a.symbol) ?? null }))
    console.log(`  ${def.name}: ${assets.map((a) => a.symbol + (a.perp ? '*' : '')).join(' ')}`)
    out.push({ id: def.id, name: def.name, description: def.description, source: def.category ? { kind: 'coingecko-category', category: def.category } : { kind: 'curated-list' }, assets })
  }
  const file = { generatedAt: new Date().toISOString(), note: 'Asset-to-narrative mapping. Category members come from CoinGecko categories (largest by market capitalisation, stablecoins and wrapped assets removed); curated lists are fixed. "perp" names the Pacifica perpetual market for the asset when one exists. Regenerate with pnpm curate:narratives.', narratives: out }
  fs.mkdirSync('src/config', { recursive: true })
  fs.writeFileSync('src/config/narratives.json', JSON.stringify(file, null, 2) + '\n')
  console.log('wrote src/config/narratives.json')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
