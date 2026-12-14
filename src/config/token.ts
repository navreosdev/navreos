import linksFile from '../../config/links.json' with { type: 'json' }
import tokenFile from '../../config/token.json' with { type: 'json' }

/**
 * The project's own token record. It is written only by `pnpm token:ca`, which reads the mint from Solana
 * mainnet before writing anything, so every figure here is what the chain answered at that moment. Until a
 * contract address is published the record says so ("CA: Soon") and nothing else: no supply, no price, no
 * utility is invented on any screen.
 */
export const CA_SOON = 'CA: Soon'

export interface TokenRecord {
  /** Whether the site mentions the token at all. */
  announce: boolean
  symbol: string | null
  /** The mint address, or null while the address is not yet published. */
  address: string | null
  network: 'solana-mainnet'
  name: string | null
  tokenProgram: 'spl-token' | 'token-2022' | null
  decimals: number | null
  supplyRaw: string | null
  mintAuthority: string | null
  freezeAuthority: string | null
  tradeUrl: string | null
  updatedAt: string | null
}

export interface SiteLinks {
  x: string | null
  telegram: string | null
  discord: string | null
  github: string | null
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

export function parseTokenRecord(raw: unknown): TokenRecord {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const program = r.tokenProgram === 'spl-token' || r.tokenProgram === 'token-2022' ? r.tokenProgram : null
  return {
    announce: r.announce === true,
    symbol: str(r.symbol)?.replace(/^\$/, '').toUpperCase() ?? null,
    address: str(r.address) && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(str(r.address) as string) ? (str(r.address) as string) : null,
    network: 'solana-mainnet',
    name: str(r.name),
    tokenProgram: program,
    decimals: typeof r.decimals === 'number' && Number.isInteger(r.decimals) && r.decimals >= 0 ? r.decimals : null,
    supplyRaw: str(r.supplyRaw) && /^\d+$/.test(str(r.supplyRaw) as string) ? (str(r.supplyRaw) as string) : null,
    mintAuthority: str(r.mintAuthority),
    freezeAuthority: str(r.freezeAuthority),
    tradeUrl: str(r.tradeUrl) && /^https:\/\//.test(str(r.tradeUrl) as string) ? (str(r.tradeUrl) as string) : null,
    updatedAt: str(r.updatedAt),
  }
}

export const TOKEN: TokenRecord = parseTokenRecord(tokenFile)

/** Only an https address counts as a link; anything else in config/links.json is treated as absent. */
const httpsUrl = (v: unknown): string | null => {
  const s = str(v)
  return s && /^https:\/\/\S+$/.test(s) ? s : null
}

export function parseLinks(raw: unknown): SiteLinks {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { x: httpsUrl(r.x), telegram: httpsUrl(r.telegram), discord: httpsUrl(r.discord), github: httpsUrl(r.github) }
}

/** The project's published accounts, from config/links.json. */
export const LINKS: SiteLinks = parseLinks(linksFile)

/** "@NavreOS" from https://x.com/NavreOS (x.com or twitter.com); null for any other address. */
export function xHandle(url: string | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    if (!/^(www\.)?(x|twitter)\.com$/.test(u.hostname)) return null
    const name = u.pathname.split('/').filter(Boolean)[0]
    return name && /^[A-Za-z0-9_]{1,15}$/.test(name) ? `@${name}` : null
  } catch {
    return null
  }
}

export interface SiteLink {
  id: keyof SiteLinks
  label: string
  /** What a screen prints for the link: the handle for X, the address without its scheme otherwise. */
  text: string
  url: string
}

const LINK_LABELS: Record<keyof SiteLinks, string> = { x: 'X', telegram: 'Telegram', discord: 'Discord', github: 'GitHub' }

/** The published links in display order, each with the text a screen prints for it. */
export function siteLinks(l: SiteLinks = LINKS): SiteLink[] {
  return (Object.keys(LINK_LABELS) as (keyof SiteLinks)[]).flatMap((id) => {
    const url = l[id]
    if (!url) return []
    const text = id === 'x' ? (xHandle(url) ?? url.replace(/^https:\/\//, '')) : url.replace(/^https:\/\//, '').replace(/\/$/, '')
    return [{ id, label: LINK_LABELS[id], text, url }]
  })
}

export type TokenState = 'none' | 'soon' | 'live'

export function tokenState(t: TokenRecord = TOKEN): TokenState {
  if (!t.announce || !t.symbol) return 'none'
  return t.address ? 'live' : 'soon'
}

/** "$NAVRE" or null when no token is announced. */
export const tokenTicker = (t: TokenRecord = TOKEN): string | null => (t.announce && t.symbol ? `$${t.symbol}` : null)

/** The status text a screen prints next to the ticker: the address when published, "CA: Soon" before. */
export const tokenStatusText = (t: TokenRecord = TOKEN): string => t.address ?? CA_SOON

export const explorerTokenUrl = (address: string): string => `https://solscan.io/token/${address}`

/** Formats a raw supply (base units) with the mint's decimals, grouped, without trailing zeros. */
export function formatSupply(raw: string, decimals: number): string {
  const digits = raw.replace(/^0+(?=\d)/, '')
  const whole = decimals > 0 ? digits.slice(0, Math.max(0, digits.length - decimals)) || '0' : digits
  const frac = decimals > 0 ? digits.slice(Math.max(0, digits.length - decimals)).padStart(decimals, '0').replace(/0+$/, '') : ''
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return frac ? `${grouped}.${frac}` : grouped
}
