/** Base58 (Bitcoin alphabet), the encoding Solana uses for addresses and signatures. Pure, no dependency. */
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const MAP = new Map([...ALPHABET].map((c, i) => [c, i]))

export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return ''
  const digits = [0]
  for (const byte of bytes) {
    let carry = byte
    for (let j = 0; j < digits.length; j += 1) {
      carry += (digits[j] as number) << 8
      digits[j] = carry % 58
      carry = (carry / 58) | 0
    }
    while (carry > 0) {
      digits.push(carry % 58)
      carry = (carry / 58) | 0
    }
  }
  let out = ''
  for (const byte of bytes) {
    if (byte !== 0) break
    out += '1'
  }
  for (let i = digits.length - 1; i >= 0; i -= 1) out += ALPHABET[digits[i] as number]
  return out
}

export function decodeBase58(text: string): Uint8Array {
  if (text.length === 0) return new Uint8Array()
  const bytes = [0]
  for (const char of text) {
    const value = MAP.get(char)
    if (value === undefined) throw new Error('not base58')
    let carry = value
    for (let j = 0; j < bytes.length; j += 1) {
      carry += (bytes[j] as number) * 58
      bytes[j] = carry & 0xff
      carry >>= 8
    }
    while (carry > 0) {
      bytes.push(carry & 0xff)
      carry >>= 8
    }
  }
  let zeros = 0
  for (const char of text) {
    if (char !== '1') break
    zeros += 1
  }
  return new Uint8Array([...new Array(zeros).fill(0), ...bytes.reverse()])
}

export const isSolanaAddress = (text: string): boolean => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text)
