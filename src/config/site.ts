/** Static identity of the site. Nothing here is read from the network. */
export const SITE = {
  name: 'NAVREOS',
  title: 'NAVREOS — AI Narrative Intelligence & Perps Terminal',
  tagline: 'DECODE THE NARRATIVE. TRADE THE MOMENTUM.',
  secondary: 'An intelligence operating system for markets that move on narratives.',
  philosophy: 'Markets move on narratives. We decode them before the crowd.',
  description: 'NAVREOS is an AI-powered market intelligence operating system on Solana: it discovers emerging market narratives, measures their momentum, analyses capital flows, constructs thematic indices and opens narrative-based perpetual markets.',
  version: '1.0',
  // Pinned by NEXT_PUBLIC_SITE_URL; on Vercel the production host is known at build time; localhost otherwise.
  url: process.env.NEXT_PUBLIC_SITE_URL || (process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:38400'),
} as const

export const SOLANA = {
  network: (process.env.NEXT_PUBLIC_SOLANA_NETWORK as 'mainnet-beta' | 'devnet' | undefined) ?? 'mainnet-beta',
  /** Wallet Standard chain identifier. */
  chain: (process.env.NEXT_PUBLIC_SOLANA_NETWORK === 'devnet' ? 'solana:devnet' : 'solana:mainnet') as 'solana:mainnet' | 'solana:devnet',
  explorer: 'https://solscan.io',
} as const

export const VENUES = {
  pacifica: {
    id: 'pacifica',
    name: 'Pacifica',
    url: 'https://app.pacifica.fi',
    docs: 'https://docs.pacifica.fi',
    apiUrl: 'https://api.pacifica.fi/api/v1',
    wsUrl: 'wss://ws.pacifica.fi/ws',
    quote: 'USDC',
    chain: 'Solana',
  },
} as const

export const SOURCES = {
  coingecko: { name: 'CoinGecko', url: 'https://www.coingecko.com' },
  defillama: { name: 'DefiLlama', url: 'https://defillama.com' },
  pacifica: { name: 'Pacifica', url: 'https://app.pacifica.fi' },
  solana: { name: 'Solana RPC', url: 'https://solana.com' },
} as const

/** Execution adapter chosen for this deployment. Paper unless the operator opted into the live venue. */
export const EXECUTION_MODE: 'paper' | 'pacifica' = process.env.NEXT_PUBLIC_NAVREOS_EXECUTION === 'pacifica' ? 'pacifica' : 'paper'

export const DISCLAIMER = 'NAVREOS scores are analytical indicators computed from public market data. They are not predictions, not investment advice and not a guarantee of any outcome. Perpetual futures are leveraged instruments: a position can lose all of its margin.'
