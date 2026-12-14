'use client'

import { EXECUTION_MODE } from '@/config/site'
import { encodeBase58 } from '@/lib/solana/base58'
import { signMessage } from '@/lib/solana/wallet'

import { postSigned, type PostResult } from './pacifica/api'
import type { LivePlan } from './pacifica/plan'
import { parseCanonicalMessage, requestBody } from './pacifica/signing'

/**
 * EXECUTION ADAPTERS. The Perp Terminal runs one of two, chosen per visitor in the order ticket:
 *
 *   paper — the default. Virtual balance in the browser, fills at the venue's live mark (see ./paper.ts).
 *   live  — real orders on Pacifica (Solana), offered only when the deployment sets
 *           NEXT_PUBLIC_NAVREOS_EXECUTION=pacifica. A request is a text message the connected wallet signs
 *           (solana:signMessage); the exact text is shown before the wallet is asked, nothing is sent
 *           without the wallet's own approval dialog, and the account, positions and orders shown are the
 *           venue's own figures read by address.
 */
export type ExecutionMode = 'paper' | 'live'

export interface AdapterInfo {
  id: ExecutionMode
  label: string
  live: boolean
  requiresWallet: boolean
  note: string
}

export const ADAPTERS: Record<ExecutionMode, AdapterInfo> = {
  paper: { id: 'paper', label: 'PAPER TRADING', live: false, requiresWallet: false, note: 'Virtual account in this browser. Fills use live venue marks; no order leaves your machine.' },
  live: { id: 'live', label: 'LIVE · PACIFICA', live: true, requiresWallet: true, note: 'Real orders on Pacifica, signed by your wallet. Leveraged positions can lose all of their margin.' },
}

/** Whether this deployment offers the live adapter at all. */
export const LIVE_AVAILABLE: boolean = EXECUTION_MODE === 'pacifica'

export type { LivePlan } from './pacifica/plan'
export { canonicalMessage, newClientOrderId, parseCanonicalMessage, sortJsonKeys } from './pacifica/signing'

/**
 * Asks the wallet to sign the plan's message and posts the signed request. The message is re-read first,
 * so the wallet is never handed text that differs from what the review showed. Every call opens the
 * wallet's approval dialog.
 */
export async function signAndSend(plan: LivePlan, account: string): Promise<PostResult> {
  const parsed = parseCanonicalMessage(plan.message)
  if (!parsed || parsed.header.type !== plan.operation) throw new Error('The request text is not canonical; nothing was signed.')
  if (Date.now() > plan.header.timestamp + plan.header.expiry_window - 2_000) throw new Error('The review expired before signing; build the order again.')
  const signature = encodeBase58(await signMessage(plan.message))
  return postSigned(plan.operation, requestBody(account, signature, parsed.header, parsed.payload))
}
