/**
 * Pacifica request signing, as documented at docs.pacifica.fi (API → Signing) and in the official Python
 * SDK (common/utils.py). A request is a small JSON object; the wallet signs its canonical text form with
 * Ed25519 and the same fields are posted next to the base58 signature.
 *
 *   message = compact JSON of { timestamp, expiry_window, type, data: payload } with keys sorted at every level
 *
 * Nothing here holds a key. The browser wallet signs the message bytes; this module only builds the text
 * and the request body, and re-reads a message to confirm it says what the review said. The format was
 * checked against the live venue on 2026-12-14 with a throwaway key: every operation below passed signature
 * verification (and was then refused for the unregistered account), a tampered body was refused at
 * verification. See tests/live/pacifica-signing.live.test.ts.
 */

/** Operation types accepted by the signature header, mapped to their REST endpoints. */
export const OPERATIONS = {
  create_order: '/orders/create',
  create_market_order: '/orders/create_market',
  cancel_order: '/orders/cancel',
  cancel_all_orders: '/orders/cancel_all',
  update_leverage: '/account/leverage',
} as const

export type Operation = keyof typeof OPERATIONS

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

export interface SignatureHeader {
  /** Milliseconds since epoch. */
  timestamp: number
  /** Milliseconds the venue accepts the signature for, counted from `timestamp`. */
  expiry_window: number
  type: Operation
}

/** How long Pacifica accepts the signature after `timestamp`. */
export const SIGNATURE_WINDOW_MS = 30_000

export function sortJsonKeys(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(sortJsonKeys)
  if (value !== null && typeof value === 'object') {
    const out: { [key: string]: JsonValue } = {}
    for (const key of Object.keys(value).sort()) out[key] = sortJsonKeys(value[key] as JsonValue)
    return out
  }
  return value
}

/** The exact text a wallet signs for one request. */
export function canonicalMessage(header: SignatureHeader, payload: Record<string, JsonValue>): string {
  return JSON.stringify(sortJsonKeys({ timestamp: header.timestamp, expiry_window: header.expiry_window, type: header.type, data: payload }))
}

/** The POST body: the signer, the signature, the header's time fields and the payload fields side by side. */
export function requestBody(account: string, signatureBase58: string, header: SignatureHeader, payload: Record<string, JsonValue>): Record<string, JsonValue> {
  return { account, signature: signatureBase58, timestamp: header.timestamp, expiry_window: header.expiry_window, ...payload }
}

export interface ParsedMessage {
  header: SignatureHeader
  payload: Record<string, JsonValue>
}

/**
 * Reads a message back and refuses anything that is not canonical or not one of the operations this
 * interface sends. Used right before signing, so a wallet is never handed text that differs from the review.
 */
export function parseCanonicalMessage(message: string): ParsedMessage | null {
  let value: unknown
  try {
    value = JSON.parse(message)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const { timestamp, expiry_window: expiryWindow, type, data } = record
  if (Object.keys(record).length !== 4) return null
  if (typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp) || timestamp <= 0) return null
  if (typeof expiryWindow !== 'number' || !Number.isSafeInteger(expiryWindow) || expiryWindow <= 0) return null
  if (typeof type !== 'string' || !(type in OPERATIONS)) return null
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null
  const header: SignatureHeader = { timestamp, expiry_window: expiryWindow, type: type as Operation }
  const payload = data as Record<string, JsonValue>
  if (canonicalMessage(header, payload) !== message) return null
  return { header, payload }
}

/** A UUID v4 for `client_order_id`, from the platform's cryptographic random source. */
export function newClientOrderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
