import 'server-only'

import { z } from 'zod'

import type { SolanaStatus } from './types'

/** Solana JSON-RPC reads from the server. The endpoint is configuration; the browser never calls an RPC. */
const RPC = process.env.SOLANA_RPC_URL?.trim() || 'https://solana-rpc.publicnode.com'

export const SOLANA_RPC_LABEL = (() => {
  try {
    return new URL(RPC).hostname
  } catch {
    return 'rpc'
  }
})()

const rpcResult = z.object({ id: z.number(), result: z.unknown().optional(), error: z.object({ message: z.string() }).optional() })

export async function rpcBatch(calls: { method: string; params?: unknown[] }[]): Promise<unknown[]> {
  const body = calls.map((c, i) => ({ jsonrpc: '2.0', id: i + 1, method: c.method, params: c.params ?? [] }))
  const res = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(12_000) })
  if (!res.ok) throw new Error(`Solana RPC answered ${res.status}`)
  const parsed = z.array(rpcResult).safeParse(await res.json())
  if (!parsed.success) throw new Error('Solana RPC returned an unexpected shape')
  const byId = new Map(parsed.data.map((r) => [r.id, r]))
  return calls.map((_, i) => {
    const r = byId.get(i + 1)
    if (!r) throw new Error('Solana RPC dropped a batch item')
    if (r.error) throw new Error(`Solana RPC: ${r.error.message}`)
    return r.result
  })
}

const epochInfo = z.object({ absoluteSlot: z.number(), blockHeight: z.number(), epoch: z.number(), slotIndex: z.number(), slotsInEpoch: z.number() })
const perf = z.array(z.object({ numTransactions: z.number(), samplePeriodSecs: z.number() }))
const version = z.object({ 'solana-core': z.string() })

export async function fetchSolanaStatus(): Promise<SolanaStatus> {
  const [e, p, v] = await rpcBatch([{ method: 'getEpochInfo' }, { method: 'getRecentPerformanceSamples', params: [1] }, { method: 'getVersion' }])
  const info = epochInfo.parse(e)
  const samples = perf.parse(p)
  const ver = version.parse(v)
  const sample = samples[0]
  return {
    slot: info.absoluteSlot,
    blockHeight: info.blockHeight,
    epoch: info.epoch,
    epochProgress: info.slotsInEpoch > 0 ? info.slotIndex / info.slotsInEpoch : 0,
    tps: sample && sample.samplePeriodSecs > 0 ? Math.round(sample.numTransactions / sample.samplePeriodSecs) : 0,
    version: ver['solana-core'],
    rpcLabel: SOLANA_RPC_LABEL,
    at: Date.now(),
  }
}

/* ------------------------------------------------------------------ wallet balances */
/** USDC mint on Solana mainnet (Circle). */
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

export interface WalletBalances {
  address: string
  sol: number
  usdc: number
  usdcAccounts: number
  at: number
}

const balanceResult = z.object({ value: z.number() })
const tokenAccounts = z.object({ value: z.array(z.object({ account: z.object({ data: z.object({ parsed: z.object({ info: z.object({ tokenAmount: z.object({ uiAmount: z.number().nullable() }) }) }) }) }) })) })

/** SOL and USDC held by a wallet, read from chain state. Nothing is written and no key is involved. */
export async function fetchWalletBalances(address: string): Promise<WalletBalances> {
  const [bal, tokens] = await rpcBatch([
    { method: 'getBalance', params: [address, { commitment: 'confirmed' }] },
    { method: 'getTokenAccountsByOwner', params: [address, { mint: USDC_MINT }, { encoding: 'jsonParsed', commitment: 'confirmed' }] },
  ])
  const lamports = balanceResult.parse(bal).value
  const accounts = tokenAccounts.parse(tokens).value
  const usdc = accounts.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0)
  return { address, sol: lamports / 1e9, usdc, usdcAccounts: accounts.length, at: Date.now() }
}
