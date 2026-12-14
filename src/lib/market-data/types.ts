/** Normalised market rows shared by the server snapshot and the browser. */

export interface AssetMarket {
  /** CoinGecko id, the key every provider is joined on. */
  id: string
  symbol: string
  name: string
  image: string | null
  price: number
  marketCap: number
  marketCapRank: number | null
  volume24h: number
  change1h: number | null
  change24h: number | null
  change7d: number | null
  change30d: number | null
  /** Hourly prices over the last 7 days (about 168 points), oldest first. */
  sparkline7d: number[]
  high24h: number | null
  low24h: number | null
  ath: number | null
  athChangePct: number | null
  lastUpdated: string
}

export interface CategoryStat {
  id: string
  name: string
  marketCap: number | null
  marketCapChange24h: number | null
  volume24h: number | null
  top3: string[]
}

export interface TrendingSnapshot {
  coinIds: string[]
  categoryNames: string[]
}

/**
 * Value locked attributed to one asset of the universe (DefiLlama): every protocol whose token is that asset,
 * versions summed, plus the chain itself for a network token. TVL is read from chain state in USD, so its
 * 24-hour change contains the price move of the locked assets as well as net deposits and withdrawals.
 */
export interface TvlFlow {
  /** CoinGecko id, the key the universe is joined on. */
  geckoId: string
  /** Value locked now, USD. */
  tvl: number
  /** Value locked 24 hours ago, USD. */
  tvlPrior: number
  /** Protocols (versions counted separately) that contributed. */
  protocols: number
  /** 1 when the asset is a network token and its chain contributed. */
  chains: number
  /** Names of the largest contributors, for the transparency notes. */
  names: string[]
}

export interface PerpMarket {
  /** Venue symbol, e.g. "kBONK". */
  symbol: string
  /** Asset symbol the market tracks, e.g. "BONK". */
  base: string
  tickSize: number
  lotSize: number
  maxLeverage: number
  isolatedOnly: boolean
  minNotional: number
  maxNotional: number
  listedAt: number
  mark: number
  mid: number | null
  oracle: number
  /** Hourly funding rate as a fraction; positive = longs pay. */
  funding: number
  nextFunding: number | null
  /** Open interest in base units (the venue reports one figure). */
  openInterest: number
  openInterestUsd: number
  volume24h: number
  yesterdayPrice: number
  change24h: number | null
  timestamp: number
}

export interface SolanaStatus {
  slot: number
  blockHeight: number
  epoch: number
  epochProgress: number
  tps: number
  version: string
  rpcLabel: string
  at: number
}
