import { definitionSchema, type IndexMarketDefinition, type PerpSpec } from './types'

/**
 * THE INDEX MARKETS. One per narrative of the radar. Constituents are fixed CoinGecko ids (the narrative
 * mapping may change; an index changes only through a new methodology version). Every rule here is public on
 * /methodology, and every figure a market prints is derived from these rules and recorded prices.
 */
const EFFECTIVE_FROM = '2026-01-05'

/** Standard perpetual contract terms. Conservative leverage: baskets of thin assets are not 50x instruments. */
function perp(symbol: string, maxLeverage: 10 | 5): PerpSpec {
  return {
    symbol: `${symbol}-PERP`,
    maxLeverage,
    // half the initial margin at maximum leverage, as the venues this terminal reads do
    maintenanceMargin: 1 / maxLeverage / 2,
    tickSize: 0.01,
    lotSize: 0.001,
    minNotional: 10,
    maxOrderNotional: 100_000,
    maxPositionNotional: 500_000,
    takerFee: 0.0006,
    makerFee: 0.0002,
    fundingIntervalHours: 1,
    fundingCapPerInterval: 0.001,
  }
}

type Rules = IndexMarketDefinition['methodology']
const rules = (over: Partial<Rules> & Pick<Rules, 'weighting' | 'constituents' | 'note'>): Rules => ({
  version: 1,
  effectiveFrom: EFFECTIVE_FROM,
  baseValue: 1000,
  minWeight: 0.02,
  maxWeight: 0.3,
  minLiquidityUsd: 250_000,
  rebalance: { schedule: 'weekly', thresholdPct: null },
  customWeights: undefined,
  ...over,
})

const RAW: IndexMarketDefinition[] = [
  {
    id: 'ai-agents',
    symbol: 'AIAGENTS',
    name: 'AI AGENTS',
    narrativeId: 'ai-agents',
    category: 'AI',
    description: 'Autonomous agents that trade, post, build and coordinate on their own tokens. The index holds the ten largest agent tokens by market capitalisation, capped so that no single agent is the market.',
    methodology: rules({ weighting: 'cap', constituents: ['venice-token', 'fetch-ai', 'virtual-protocol', 'kite-2', 'origintrail', 'stp-network', 'elsa', 'iotex', 'holoworld', 'ai-rig-complex'], maxWeight: 0.3, note: 'Market-cap weights, 30% maximum per asset, 2% minimum, weekly rebalance.' }),
    perp: perp('AIAGENTS', 10),
    status: 'active',
  },
  {
    id: 'defi',
    symbol: 'DEFI',
    name: 'DEFI',
    narrativeId: 'defi',
    category: 'DEFI',
    description: 'Exchanges, lending, perpetuals and the protocols that route capital. Cap-weighted over the largest DeFi tokens, capped at 25% so Hyperliquid and Chainlink do not become the whole basket.',
    methodology: rules({ weighting: 'cap', constituents: ['hyperliquid', 'chainlink', 'bitway', 'uniswap', 'aave', 'ethena', 'rain', 'just', 'ondo-finance', 'aster-2'], maxWeight: 0.25, note: 'Market-cap weights, 25% maximum per asset, 2% minimum, weekly rebalance.' }),
    perp: perp('DEFI', 10),
    status: 'active',
  },
  {
    id: 'depin',
    symbol: 'DEPIN',
    name: 'DEPIN',
    narrativeId: 'depin',
    category: 'INFRASTRUCTURE',
    description: 'Decentralised physical infrastructure: wireless, sensors, storage, energy and mapping. Cap-weighted with a 25% ceiling.',
    methodology: rules({ weighting: 'cap', constituents: ['bittensor', 'render-token', 'beldex', 'bittorrent', 'filecoin', 'grass', 'the-graph', 'geodnet', 'zebec-network', 'jasmycoin'], maxWeight: 0.25, note: 'Market-cap weights, 25% maximum per asset, 2% minimum, weekly rebalance.' }),
    perp: perp('DEPIN', 10),
    status: 'active',
  },
  {
    id: 'memecoins',
    symbol: 'MEME',
    name: 'MEME',
    narrativeId: 'memecoins',
    category: 'CULTURE',
    description: 'Attention assets; culture priced in real time. Cap-weighted with a 35% ceiling (Dogecoin would otherwise be two thirds of the basket) and rebalanced weekly or when any weight drifts ten points.',
    methodology: rules({ weighting: 'cap', constituents: ['dogecoin', 'shiba-inu', 'pepe', 'ape-and-pepe', 'official-trump', 'spx6900', 'pudgy-penguins', 'bonk', 'floki', 'coco-2'], maxWeight: 0.35, minLiquidityUsd: 1_000_000, rebalance: { schedule: 'weekly', thresholdPct: 10 }, note: 'Market-cap weights, 35% maximum per asset, 2% minimum, 1M USD volume floor, weekly rebalance or at 10 pp drift.' }),
    perp: perp('MEME', 5),
    status: 'active',
  },
  {
    id: 'solana-ecosystem',
    symbol: 'SOLECO',
    name: 'SOLANA ECOSYSTEM',
    narrativeId: 'solana-ecosystem',
    category: 'ECOSYSTEMS',
    description: 'Assets native to Solana: the chain, its DeFi, its memes and its infrastructure. Custom weights published here: SOL 30, JUP 15, PUMP 10, RAY 8, BONK 7, then 6 each for JTO, PYTH, KMNO, DRIFT and WIF.',
    methodology: rules({
      weighting: 'custom',
      constituents: ['solana', 'jupiter-exchange-solana', 'pump-fun', 'raydium', 'bonk', 'jito-governance-token', 'pyth-network', 'kamino', 'drift-protocol', 'dogwifcoin'],
      customWeights: { solana: 30, 'jupiter-exchange-solana': 15, 'pump-fun': 10, raydium: 8, bonk: 7, 'jito-governance-token': 6, 'pyth-network': 6, kamino: 6, 'drift-protocol': 6, dogwifcoin: 6 },
      maxWeight: 0.3,
      rebalance: { schedule: 'monthly', thresholdPct: 8 },
      note: 'Published custom weights, 30% maximum, monthly rebalance or at 8 pp drift.',
    }),
    perp: perp('SOLECO', 10),
    status: 'active',
  },
  {
    id: 'ai-infrastructure',
    symbol: 'AIINFRA',
    name: 'AI INFRASTRUCTURE',
    narrativeId: 'ai-infrastructure',
    category: 'AI',
    description: 'Networks that train, serve, verify or pay for machine intelligence. Cap-weighted with a 25% ceiling.',
    methodology: rules({ weighting: 'cap', constituents: ['near', 'bittensor', 'pieverse', 'internet-computer', 'pearl-2', 'render-token', 'grass', 'sentient', 'unibase', 'the-graph'], maxWeight: 0.25, note: 'Market-cap weights, 25% maximum per asset, 2% minimum, weekly rebalance.' }),
    perp: perp('AIINFRA', 10),
    status: 'active',
  },
  {
    id: 'rwa',
    symbol: 'RWA',
    name: 'RWA',
    narrativeId: 'rwa',
    category: 'ASSETS',
    description: 'Credit, treasuries, property and commodities brought on-chain. Weighted by 24-hour traded volume, so the index follows where real-world-asset tokens actually change hands, capped at 25%.',
    methodology: rules({ weighting: 'volume', constituents: ['figure-heloc', 'chainlink', 'stellar', 'quant-network', 'ondo-finance', 'algorand', 'injective-protocol', 'xdce-crowd-sale', 'hash-2', 'kinesis-gold'], maxWeight: 0.25, note: '24h-volume weights, 25% maximum per asset, 2% minimum, weekly rebalance.' }),
    perp: perp('RWA', 10),
    status: 'active',
  },
  {
    id: 'privacy',
    symbol: 'PRIVACY',
    name: 'PRIVACY',
    narrativeId: 'privacy',
    category: 'PRIVACY',
    description: 'Shielded transfers, confidential computation and private settlement. Cap-weighted with a 40% ceiling: Zcash and Monero carry the sector and the cap keeps both in view.',
    methodology: rules({ weighting: 'cap', constituents: ['zcash', 'monero', 'decred', 'mimblewimblecoin', 'pirate-chain', 'nockchain', 'zano', 'verge', 'epic-cash', 'zcoin'], maxWeight: 0.4, minLiquidityUsd: 100_000, note: 'Market-cap weights, 40% maximum per asset, 2% minimum, 100k USD volume floor, weekly rebalance.' }),
    perp: perp('PRIVACY', 10),
    status: 'active',
  },
  {
    id: 'gaming',
    symbol: 'GAMING',
    name: 'GAMING',
    narrativeId: 'gaming',
    category: 'GAMING',
    description: 'Games, game chains and the economies inside them. Equal-weighted: ten tokens, ten percent each, reset weekly.',
    methodology: rules({ weighting: 'equal', constituents: ['beam-2', 'geodnet', 'gmt-token', 'floki', 'rollbit-coin', 'decentraland', 'axie-infinity', 'the-sandbox', 'immutable-x', 'superfarm'], minWeight: 0.05, maxWeight: 0.2, note: 'Equal weights (10% each while all ten are eligible), weekly rebalance.' }),
    perp: perp('GAMING', 10),
    status: 'active',
  },
  {
    id: 'oracles',
    symbol: 'ORACLE',
    name: 'ORACLE',
    narrativeId: 'oracles',
    category: 'INFRASTRUCTURE',
    description: 'Price feeds and data networks that settle everything else. Equal-weighted so the index measures the sector, not Chainlink alone; rebalanced daily.',
    methodology: rules({ weighting: 'equal', constituents: ['chainlink', 'pyth-network', 'redstone-oracles', 'tellor', 'xyo-network', 'api3', 'band-protocol', 'uma', 'apro', 'dia-data'], minWeight: 0.05, maxWeight: 0.2, minLiquidityUsd: 100_000, rebalance: { schedule: 'daily', thresholdPct: null }, note: 'Equal weights, 100k USD volume floor, daily rebalance at 00:00 UTC.' }),
    perp: perp('ORACLE', 10),
    status: 'active',
  },
  {
    id: 'layer-2',
    symbol: 'L2',
    name: 'LAYER 2',
    narrativeId: 'layer-2',
    category: 'INFRASTRUCTURE',
    description: 'Rollups and scaling networks that settle to a base chain. Cap-weighted with a 25% ceiling.',
    methodology: rules({ weighting: 'cap', constituents: ['mantle', 'arbitrum', 'polygon-ecosystem-token', 'blockstack', 'starknet', 'optimism', 'zksync', 'immutable-x', 'linea', 'soon-2'], maxWeight: 0.25, note: 'Market-cap weights, 25% maximum per asset, 2% minimum, weekly rebalance.' }),
    perp: perp('L2', 10),
    status: 'active',
  },
  {
    id: 'decentralized-compute',
    symbol: 'COMPUTE',
    name: 'DECENTRALIZED COMPUTING',
    narrativeId: 'decentralized-compute',
    category: 'INFRASTRUCTURE',
    description: 'GPU, storage, bandwidth and inference sold by machines, paid in tokens. Cap-weighted with a 25% ceiling.',
    methodology: rules({ weighting: 'cap', constituents: ['render-token', 'akash-network', 'nosana', 'bittensor', 'aethir', 'golem', 'grass', 'internet-computer', 'oasis-network', 'the-graph'], maxWeight: 0.25, note: 'Market-cap weights, 25% maximum per asset, 2% minimum, weekly rebalance.' }),
    perp: perp('COMPUTE', 10),
    status: 'active',
  },
  {
    id: 'new-chains',
    symbol: 'NEWL1',
    name: 'NEW CHAINS',
    narrativeId: 'new-chains',
    category: 'ECOSYSTEMS',
    description: 'Layer-1 networks that launched or relaunched recently and still trade on their listing narrative. Cap-weighted, 25% ceiling, 5x maximum leverage because listing-phase assets gap.',
    methodology: rules({ weighting: 'cap', constituents: ['monad', 'sui', 'aptos', 'sei-network', 'berachain-bera', 'plasma', 'megaeth', 'doublezero', 'initia', 'movement'], maxWeight: 0.25, note: 'Market-cap weights, 25% maximum per asset, 2% minimum, weekly rebalance.' }),
    perp: perp('NEWL1', 5),
    status: 'active',
  },
  {
    id: 'tokenized-assets',
    symbol: 'TOKENIZED',
    name: 'TOKENIZED ASSETS',
    narrativeId: 'tokenized-assets',
    category: 'ASSETS',
    description: 'Gold, stocks, funds and treasuries as on-chain tokens. Equal-weighted among the eligible tokens; many trade thinly, so the liquidity floor decides membership at every rebalance and leverage is capped at 5x.',
    methodology: rules({ weighting: 'equal', constituents: ['figure-heloc', 'kinesis-gold', 'nvidia-bstocks', 'kinesis-silver', 'nvidia-xstock', 'spacex-bstocks-tokenized-stock', 'circle-internet-group-bstock', 'tether-gold-tokens', 'circle-xstock', 'strategy-pp-variable-xstock'], minWeight: 0.05, maxWeight: 0.25, minLiquidityUsd: 100_000, note: 'Equal weights among eligible tokens, 100k USD volume floor, weekly rebalance.' }),
    perp: perp('TOKENIZED', 5),
    status: 'active',
  },
]

export const INDEX_DEFINITIONS: IndexMarketDefinition[] = RAW.map((d) => definitionSchema.parse(d))

export const INDEX_BY_ID: Record<string, IndexMarketDefinition> = Object.fromEntries(INDEX_DEFINITIONS.map((d) => [d.id, d]))
export const INDEX_BY_PERP: Record<string, IndexMarketDefinition> = Object.fromEntries(INDEX_DEFINITIONS.map((d) => [d.perp.symbol, d]))

export const indexDefinition = (id: string): IndexMarketDefinition | null => INDEX_BY_ID[id] ?? null
export const INDEX_CONSTITUENT_IDS: string[] = [...new Set(INDEX_DEFINITIONS.flatMap((d) => d.methodology.constituents))]

export const CATEGORY_LABELS: Record<IndexMarketDefinition['category'], string> = { AI: 'AI', DEFI: 'DeFi', INFRASTRUCTURE: 'Infrastructure', CULTURE: 'Culture', ECOSYSTEMS: 'Ecosystems', ASSETS: 'Assets', PRIVACY: 'Privacy', GAMING: 'Gaming' }
