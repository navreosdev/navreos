import { generateKeyPairSync, sign } from 'node:crypto'

import { afterAll, describe, expect, it } from 'vitest'

import { VENUES } from '@/config/site'
import { canonicalMessage, OPERATIONS, requestBody, SIGNATURE_WINDOW_MS, type JsonValue, type Operation } from '@/lib/execution/pacifica/signing'
import { encodeBase58 } from '@/lib/solana/base58'

/**
 * Proves the signing format against the live venue without funds: a throwaway Ed25519 key signs every
 * operation the terminal sends. Pacifica verifies the signature first, then refuses the account because it
 * never deposited (403, "registered"); a tampered body never gets past verification (400). Run with
 * `pnpm verify:pacifica`; the key exists only for the life of this process.
 */
const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const address = encodeBase58(new Uint8Array(Buffer.from((publicKey.export({ format: 'jwk' }) as { x: string }).x, 'base64url')))
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function signed(op: Operation, payload: Record<string, JsonValue>) {
  const header = { timestamp: Date.now(), expiry_window: SIGNATURE_WINDOW_MS, type: op }
  const message = canonicalMessage(header, payload)
  const signature = encodeBase58(new Uint8Array(sign(null, Buffer.from(message, 'utf8'), privateKey)))
  return { header, message, body: requestBody(address, signature, header, payload) }
}

async function post(op: Operation, body: Record<string, JsonValue>) {
  const r = await fetch(`${VENUES.pacifica.apiUrl}${OPERATIONS[op]}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) })
  const text = await r.text()
  await wait(1200) // 100 request credits a minute per address; stay far below it
  return { status: r.status, text }
}

const CASES: [Operation, Record<string, JsonValue>][] = [
  ['create_market_order', { symbol: 'SOL', side: 'bid', amount: '0.1', reduce_only: false, slippage_percent: '0.5', client_order_id: 'navreos-verify-market' }],
  ['create_order', { symbol: 'SOL', side: 'bid', amount: '0.1', price: '10', tif: 'GTC', reduce_only: false, client_order_id: 'navreos-verify-limit' }],
  ['cancel_order', { symbol: 'SOL', order_id: 1 }],
  ['cancel_all_orders', { all_symbols: false, exclude_reduce_only: false, symbol: 'SOL' }],
  ['update_leverage', { symbol: 'SOL', leverage: 5 }],
]

describe('pacifica accepts the signature format for an unregistered key', () => {
  afterAll(() => console.log(`throwaway signer ${address} (never funded, discarded)`))

  for (const [op, payload] of CASES) {
    it(`${op}: signature verified, account refused as unregistered`, async () => {
      const { body } = signed(op, payload)
      const r = await post(op, body)
      expect(r.status, r.text).toBe(403)
      expect(r.text).toMatch(/regist/i)
    })
  }

  it('a body that differs from the signed text is refused at verification', async () => {
    const { body } = signed('create_market_order', CASES[0]![1])
    const r = await post('create_market_order', { ...body, amount: '0.2' })
    expect(r.status, r.text).toBe(400)
    expect(r.text).toMatch(/signature/i)
  })
})
