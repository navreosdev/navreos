/**
 * EXECUTION ADAPTERS for index perpetuals. One is available; the other is the honest state of the venues.
 *
 *   paper — the only adapter that can execute today: a virtual account in the browser, filled at the index
 *           engine's mark, with the contract terms published for each market.
 *   venue — a real Solana venue listing these baskets. None exists (see RESEARCH): Pacifica lists a fixed set
 *           of single-asset perpetuals and no builder markets; Drift was exploited in April 2026 and relaunched
 *           as Velocity with governance-listed markets in private beta; Percolator launches single-token perps.
 *           The adapter is declared so the ticket, the account panel and the risk engine do not change when
 *           a venue appears; until then it is marked unavailable and nothing pretends otherwise.
 */
export type IndexAdapterId = 'paper' | 'venue'

export interface IndexAdapterInfo {
  id: IndexAdapterId
  label: string
  available: boolean
  live: boolean
  requiresWallet: boolean
  note: string
}

export const INDEX_ADAPTERS: Record<IndexAdapterId, IndexAdapterInfo> = {
  paper: { id: 'paper', label: 'PAPER · INDEX', available: true, live: false, requiresWallet: false, note: 'Virtual account in this browser. Fills at the index mark with the simulated impact printed in the ticket; no order leaves your machine.' },
  venue: { id: 'venue', label: 'VENUE · UNAVAILABLE', available: false, live: true, requiresWallet: true, note: 'No Solana venue lists basket index perpetuals as of 2026-12-14. When one does, orders will be built here, signed by your wallet and confirmed on-chain before anything is called executed.' },
}

export const VENUE_RESEARCH = [
  { venue: 'Pacifica', finding: 'Fixed list of 69 single-asset perpetual pairs; no permissionless or builder markets. Used by this terminal for single constituents and for the real funding rates behind the index funding.' },
  { venue: 'Drift / Velocity', finding: 'Drift was exploited in April 2026 and relaunched as Velocity; markets are listed by governance and the relaunch is in private beta. No basket instruments.' },
  { venue: 'Percolator', finding: 'Permissionless launcher for single-SPL-token perpetuals; audit pending. A basket is not a single token, so an index cannot be listed as is.' },
  { venue: 'Centralised venues', finding: 'Basket perpetuals exist off-chain (BitMEX MEMEMEX / DEFIMEX, Gemini Top-5 and L2 index perps, Kraken LCAP), which is the precedent this engine follows for methodology and settlement rules.' },
] as const
