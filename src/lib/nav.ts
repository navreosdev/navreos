/** Navigation and the command palette's vocabulary, shared by the sidebar, the palette and its tests. */
export interface NavItem {
  href: string
  label: string
  code: string
  short: string
}

export const NAV: NavItem[] = [
  { href: '/terminal', label: 'OVERVIEW', code: '00', short: 'OVR' },
  { href: '/radar', label: 'NARRATIVE RADAR', code: '01', short: 'RDR' },
  { href: '/quant', label: 'QUANT ENGINE', code: '02', short: 'QNT' },
  { href: '/forge', label: 'INDEX FORGE', code: '03', short: 'IDX' },
  { href: '/markets', label: 'INDEX MARKETS', code: '04', short: 'IDM' },
  { href: '/perps', label: 'PERP TERMINAL', code: '05', short: 'PRP' },
  { href: '/agent', label: 'AI QUANT AGENT', code: '06', short: 'AGT' },
  { href: '/watchlist', label: 'WATCHLISTS', code: '07', short: 'WCH' },
  { href: '/settings', label: 'SETTINGS', code: '08', short: 'SET' },
  { href: '/methodology', label: 'METHODOLOGY', code: '09', short: 'MTH' },
  { href: '/docs', label: 'SYSTEM DOCS', code: '10', short: 'DOC' },
]

export interface Command {
  name: string
  description: string
  /** Builds the destination from the argument text (may be empty). */
  to: (arg: string) => string
  argHint?: string
}

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const COMMANDS: Command[] = [
  { name: '/radar', description: 'Narrative Radar; add a narrative id to open it', argHint: '[narrative]', to: (a) => (a ? `/radar/${slug(a)}` : '/radar') },
  { name: '/markets', description: 'Index Markets: basket perpetuals on narratives; add an index id to open it', argHint: '[index]', to: (a) => (a ? `/markets/${slug(a)}` : '/markets') },
  { name: '/perps', description: 'Perp Terminal (single-asset venue markets); add a symbol to select the market', argHint: '[symbol]', to: (a) => (a ? `/perps?m=${encodeURIComponent(a.trim().toUpperCase())}` : '/perps') },
  { name: '/methodology', description: 'Index methodology: weighting, eligibility, rebalancing, price sources, funding, risk', to: () => '/methodology' },
  { name: '/indices', description: 'Index Forge: build and backtest thematic baskets', to: () => '/forge' },
  { name: '/quant', description: 'Quant Engine: momentum, flow, correlation, volatility', to: () => '/quant' },
  { name: '/compare', description: 'Compare narratives side by side', argHint: '[a,b]', to: (a) => (a ? `/radar/compare?ids=${encodeURIComponent(a.split(/[\s,]+/).filter(Boolean).map(slug).join(','))}` : '/radar/compare') },
  { name: '/portfolio', description: 'Positions, orders and account of the Perp Terminal', to: () => '/perps#account' },
  { name: '/agent', description: 'AI Quant Agent; add a question to ask it', argHint: '[question]', to: (a) => (a ? `/agent?q=${encodeURIComponent(a.trim())}` : '/agent') },
  { name: '/watchlist', description: 'Your market watchlist', to: () => '/watchlist' },
  { name: '/overview', description: 'Terminal overview panels', to: () => '/terminal' },
  { name: '/settings', description: 'Weights, display and data settings', to: () => '/settings' },
  { name: '/token', description: 'The project token record: ticker, contract address, chain facts', to: () => '/docs#token' },
  { name: '/help', description: 'System documentation and the command list', to: () => '/docs#commands' },
  { name: '/home', description: 'Back to the landing page', to: () => '/' },
]

/** Resolves typed text ("/radar ai agents") to a destination, or null when no command matches. */
export function resolveCommand(text: string): { command: Command; href: string } | null {
  const t = text.trim()
  if (!t) return null
  const [head = '', ...rest] = t.split(/\s+/)
  const name = head.startsWith('/') ? head.toLowerCase() : `/${head.toLowerCase()}`
  const command = COMMANDS.find((c) => c.name === name) ?? COMMANDS.find((c) => c.name.startsWith(name))
  if (!command) return null
  return { command, href: command.to(rest.join(' ')) }
}

export function filterCommands(text: string): Command[] {
  const t = text.trim().toLowerCase().replace(/^\//, '')
  const head = t.split(/\s+/)[0] ?? ''
  if (!head) return COMMANDS
  return COMMANDS.filter((c) => c.name.slice(1).startsWith(head) || c.description.toLowerCase().includes(head))
}
