'use client'

import { z } from 'zod'

import { VENUES } from '@/config/site'
import { envelope, rowsOf } from '@/lib/market-data/pacifica/types'
import { isSolanaAddress } from '@/lib/solana/base58'

import { OPERATIONS, type JsonValue, type Operation } from './signing'
import { accountSchema, fundingHistorySchema, openOrderSchema, orderHistorySchema, positionSchema, settingsSchema, tradeHistorySchema, type AccountBundle, type LeverageSettings, type RawAccount, type RawFundingHistory, type RawOpenOrder, type RawOrderHistory, type RawPosition, type RawTradeHistory } from './types'

/**
 * Pacifica account reads and signed writes, from the browser. Account data is public by address (no key, no
 * session), so the connected wallet's positions, orders and history are read directly; the rate limit is
 * per visitor address. Writes carry the wallet's Ed25519 signature over the canonical message (see
 * ./signing.ts). Only fixed paths on the official host are ever requested.
 */
const BASE = VENUES.pacifica.apiUrl

export class LiveApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'LiveApiError'
  }
}

async function send(path: string, init: RequestInit, signal?: AbortSignal): Promise<{ status: number; body: unknown }> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { ...init, signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new LiveApiError('Pacifica could not be reached from this browser.', 0)
  }
  const body: unknown = await res.json().catch(() => null)
  return { status: res.status, body }
}

const message = (status: number, env: { error?: string | null } | null): string => (status === 429 ? 'Pacifica is rate limiting this connection; readings resume within a minute.' : env?.error ? `Pacifica: ${env.error}` : `Pacifica answered ${status}.`)

/** GET a fixed path and validate `data`. A 404 with `allowMissing` resolves to null. */
async function get<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal, allowMissing = false): Promise<T | null> {
  const { status, body } = await send(path, { method: 'GET', headers: { accept: 'application/json' } }, signal)
  const env = envelope.safeParse(body)
  if (status === 404 && allowMissing) return null
  if (status < 200 || status >= 300 || !env.success || env.data.success === false) throw new LiveApiError(message(status, env.success ? env.data : null), status)
  const parsed = schema.safeParse(env.data.data)
  if (!parsed.success) throw new LiveApiError('Pacifica returned data in an unexpected shape, so it is not shown.', 502)
  return parsed.data
}

const account = (address: string): string => {
  if (!isSolanaAddress(address)) throw new LiveApiError('Not a Solana address.', 400)
  return address
}

export const liveApi = {
  account: (address: string, signal?: AbortSignal) => get(`/account?account=${account(address)}`, accountSchema, signal, true),
  positions: (address: string, signal?: AbortSignal) => get(`/positions?account=${account(address)}`, rowsOf(positionSchema), signal) as Promise<RawPosition[]>,
  openOrders: (address: string, signal?: AbortSignal) => get(`/orders?account=${account(address)}`, rowsOf(openOrderSchema), signal) as Promise<RawOpenOrder[]>,
  settings: (address: string, signal?: AbortSignal) => get(`/account/settings?account=${account(address)}`, settingsSchema, signal, true),
  tradeHistory: (address: string, signal?: AbortSignal) => get(`/trades/history?account=${account(address)}&limit=50`, rowsOf(tradeHistorySchema), signal) as Promise<RawTradeHistory[]>,
  orderHistory: (address: string, signal?: AbortSignal) => get(`/orders/history?account=${account(address)}&limit=50`, rowsOf(orderHistorySchema), signal) as Promise<RawOrderHistory[]>,
  fundingHistory: (address: string, signal?: AbortSignal) => get(`/funding/history?account=${account(address)}&limit=50`, rowsOf(fundingHistorySchema), signal) as Promise<RawFundingHistory[]>,
}

/** Everything the order ticket and the account panel need, in four reads. An unregistered wallet gives `account: null`. */
export async function readAccountBundle(address: string, signal?: AbortSignal): Promise<AccountBundle> {
  const acc: RawAccount | null = await liveApi.account(address, signal)
  if (!acc) return { account: null, positions: [], orders: [], settings: {} }
  const [positions, orders, rawSettings] = await Promise.all([liveApi.positions(address, signal), liveApi.openOrders(address, signal), liveApi.settings(address, signal).catch(() => null)])
  const settings: LeverageSettings = {}
  for (const s of rawSettings?.margin_settings ?? []) settings[s.symbol] = { leverage: s.leverage, isolated: s.isolated }
  return { account: acc, positions, orders, settings }
}

export interface PostResult {
  ok: boolean
  status: number
  /** The venue's own explanation when it refuses a request; empty on success. */
  message: string
  errorId: string | null
  data: unknown
}

/** POST a signed request body to the operation's endpoint. Network failures throw; a refusal resolves with `ok: false`. */
export async function postSigned(operation: Operation, body: Record<string, JsonValue>, signal?: AbortSignal): Promise<PostResult> {
  const { status, body: raw } = await send(OPERATIONS[operation], { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify(body) }, signal)
  const env = (raw && typeof raw === 'object' ? raw : {}) as { success?: boolean; error?: string | null; error_id?: string | null; data?: unknown }
  const ok = status >= 200 && status < 300 && env.success !== false
  return { ok, status, message: ok ? '' : message(status, env), errorId: env.error_id ?? null, data: env.data !== undefined ? env.data : raw }
}
