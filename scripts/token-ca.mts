/**
 * Writes the project's own token record, config/token.json, after reading the mint from Solana mainnet.
 *
 *   pnpm token:ca <mint> --check                 read the mint and report; write nothing
 *   pnpm token:ca <mint> [--trade=https://...]   read, then write the address and what was read
 *   pnpm token:ca <mint> --deploy                the same, then check, ship and confirm the live page shows it
 *   pnpm token:ca --soon [--symbol=XYZ] [--deploy]   announce "CA: Soon" (no address anywhere on the site)
 *   pnpm token:ca --clear [--deploy]             say nothing about a token at all
 *
 * The address must be a token mint on mainnet-beta (the endpoint's genesis hash is checked first). When the
 * chain reports a symbol, it must be the expected one ($NAVRE unless --symbol=XYZ changes the expectation;
 * --force keeps the record's symbol whatever the chain says). Nothing that is not a mint is ever accepted.
 * Everything recorded (program, decimals, supply, authorities) is what the chain answered at that moment;
 * nothing about allocation, taxes or mechanics is ever written here, because the chain does not say it.
 *
 * The RPC endpoint is SOLANA_RPC_URL, or the key-free public endpoint solana-rpc.publicnode.com.
 * --deploy publishes to production (pnpm ship). Use it only when asked to publish.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { CA_SOON, formatSupply, parseTokenRecord } from '../src/config/token.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = path.join(root, 'config', 'token.json')
const args = process.argv.slice(2)
const flag = (name: string) => args.includes(`--${name}`)
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const mint = args.find((a) => !a.startsWith('--'))
const current = parseTokenRecord(JSON.parse(readFileSync(file, 'utf8')))
const PROJECT_NAME = 'NavreOS'
const DEFAULT_SYMBOL = 'NAVRE'
const symbolOption = option('symbol') ?? current.symbol ?? DEFAULT_SYMBOL
const symbol = symbolOption ? symbolOption.replace(/^\$/, '').toUpperCase() : null
const EMPTY = { name: null, tokenProgram: null, decimals: null, supplyRaw: null, mintAuthority: null, freezeAuthority: null, tradeUrl: null, updatedAt: null }

const RPC = process.env.SOLANA_RPC_URL?.trim() || 'https://solana-rpc.publicnode.com'
const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const PROGRAMS: Record<string, 'spl-token' | 'token-2022'> = {
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: 'spl-token',
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: 'token-2022',
}
const METAPLEX = 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s'

// ---- the little of Solana's address arithmetic this script needs (no SDK) ---------------------------------
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
function b58decode(text: string): Uint8Array {
  let n = 0n
  for (const ch of text) {
    const i = B58.indexOf(ch)
    if (i < 0) throw new Error('not base58')
    n = n * 58n + BigInt(i)
  }
  const bytes: number[] = []
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn))
    n >>= 8n
  }
  for (const ch of text) {
    if (ch !== '1') break
    bytes.unshift(0)
  }
  return Uint8Array.from(bytes)
}
function b58encode(bytes: Uint8Array): string {
  let n = 0n
  for (const b of bytes) n = (n << 8n) | BigInt(b)
  let out = ''
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out
    n /= 58n
  }
  for (const b of bytes) {
    if (b !== 0) break
    out = `1${out}`
  }
  return out
}
const P = 2n ** 255n - 19n
const mod = (a: bigint) => ((a % P) + P) % P
function pow(base: bigint, exp: bigint): bigint {
  let result = 1n
  let b = mod(base)
  let e = exp
  while (e > 0n) {
    if (e & 1n) result = mod(result * b)
    b = mod(b * b)
    e >>= 1n
  }
  return result
}
const D = mod(-121665n * pow(121666n, P - 2n))
/** Whether 32 bytes decode to a point on the ed25519 curve. A program-derived address must not. */
function onCurve(bytes: Uint8Array): boolean {
  let y = 0n
  for (let i = 31; i >= 0; i -= 1) y = (y << 8n) | BigInt(i === 31 ? (bytes[i] ?? 0) & 0x7f : (bytes[i] ?? 0))
  if (y >= P) return false
  const y2 = mod(y * y)
  const u = mod(y2 - 1n)
  const v = mod(D * y2 + 1n)
  const v3 = mod(v * v * v)
  const x = mod(u * v3 * pow(u * v3 * v3 * v, (P - 5n) / 8n))
  const vx2 = mod(v * x * x)
  return vx2 === u || vx2 === mod(-u)
}
function programAddress(seeds: Uint8Array[], programId: Uint8Array): string {
  for (let bump = 255; bump >= 0; bump -= 1) {
    const hash = createHash('sha256')
    for (const seed of seeds) hash.update(seed)
    hash.update(Uint8Array.of(bump)).update(programId).update('ProgramDerivedAddress')
    const digest = new Uint8Array(hash.digest())
    if (!onCurve(digest)) return b58encode(digest)
  }
  throw new Error('no program address found')
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20_000) })
      const body = (await response.json()) as { result?: T; error?: { message: string } }
      if (body.error) throw new Error(body.error.message)
      return body.result as T
    } catch (error) {
      if (attempt >= 2) throw error
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)))
    }
  }
}

type ParsedMint = { program: 'spl-token' | 'token-2022'; decimals: number; supply: string; mintAuthority: string | null; freezeAuthority: string | null; name: string | null; symbol: string | null; metadataSource: string | null }

/** Name and symbol from the Metaplex metadata account of a mint, when one exists. */
async function metaplexMetadata(address: string): Promise<{ name: string; symbol: string } | null> {
  const program = b58decode(METAPLEX)
  const account = programAddress([new TextEncoder().encode('metadata'), program, b58decode(address)], program)
  const info = await rpc<{ value: null | { owner: string; data: [string, string] } }>('getAccountInfo', [account, { encoding: 'base64', commitment: 'finalized' }]).catch(() => null)
  if (!info?.value || info.value.owner !== METAPLEX) return null
  // key (1) + update authority (32) + mint (32), then the name and the symbol, each with a length prefix
  const bytes = Buffer.from(info.value.data[0], 'base64').subarray(65)
  const text = (offset: number) => {
    const length = bytes.readUInt32LE(offset)
    return { value: bytes.subarray(offset + 4, offset + 4 + length).toString('utf8').replace(/\0+$/g, '').trim(), next: offset + 4 + length }
  }
  try {
    const name = text(0)
    const sym = text(name.next)
    return { name: name.value, symbol: sym.value }
  } catch {
    return null
  }
}

async function readMint(address: string): Promise<{ ok: true; mint: ParsedMint; slot: number } | { ok: false; message: string }> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return { ok: false, message: 'That is not a Solana address.' }
  const genesis = await rpc<string>('getGenesisHash', [])
  if (genesis !== MAINNET_GENESIS) return { ok: false, message: `The RPC endpoint is not Solana mainnet (genesis ${genesis}).` }
  const info = await rpc<{ context: { slot: number }; value: null | { owner: string; data: unknown } }>('getAccountInfo', [address, { encoding: 'jsonParsed', commitment: 'finalized' }])
  if (!info.value) return { ok: false, message: 'No account exists at that address on mainnet.' }
  const program = PROGRAMS[info.value.owner]
  const parsed = (info.value.data as { parsed?: { type?: string; info?: Record<string, unknown> } }).parsed
  if (!program || parsed?.type !== 'mint' || !parsed.info) return { ok: false, message: `That account is not a token mint (owner ${info.value.owner}).` }
  const i = parsed.info
  let name: string | null = null
  let sym: string | null = null
  let metadataSource: string | null = null
  const extension = (Array.isArray(i.extensions) ? i.extensions : []).find((e: { extension?: string }) => e.extension === 'tokenMetadata') as { state?: { name?: string; symbol?: string } } | undefined
  if (extension?.state) {
    name = extension.state.name?.trim() || null
    sym = extension.state.symbol?.trim() || null
    metadataSource = 'Token-2022 metadata extension'
  } else {
    const metaplex = await metaplexMetadata(address)
    if (metaplex) {
      name = metaplex.name || null
      sym = metaplex.symbol || null
      metadataSource = 'Metaplex metadata account'
    }
  }
  return {
    ok: true,
    slot: info.context.slot,
    mint: { program, decimals: Number(i.decimals), supply: String(i.supply), mintAuthority: typeof i.mintAuthority === 'string' ? i.mintAuthority : null, freezeAuthority: typeof i.freezeAuthority === 'string' ? i.freezeAuthority : null, name, symbol: sym, metadataSource },
  }
}

function write(next: Record<string, unknown>): void {
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`)
  console.log(`\nwrote config/token.json: ${next.address ? `$${next.symbol} ${next.address}` : next.announce ? `$${next.symbol} ${CA_SOON}` : 'no token announced'}`)
}

/** Checks, ships and reads the live page back (the ship script compares the live token state with the record). */
function deploy(): boolean {
  console.log('\n> pnpm ship')
  return spawnSync('pnpm ship', { cwd: root, stdio: 'inherit', shell: true }).status === 0
}

async function main(): Promise<number> {
  if (flag('clear')) {
    write({ announce: false, symbol: null, address: null, network: 'solana-mainnet', ...EMPTY })
    if (flag('deploy')) return deploy() ? 0 : 1
    console.log('Rebuild and redeploy the site for the change to appear (pnpm ship).')
    return 0
  }
  if (flag('soon')) {
    if (!symbol) {
      console.error('--soon needs a symbol: pnpm token:ca --soon --symbol=XYZ')
      return 2
    }
    write({ announce: true, symbol, address: null, network: 'solana-mainnet', ...EMPTY, name: PROJECT_NAME })
    if (flag('deploy')) return deploy() ? 0 : 1
    console.log('Rebuild and redeploy the site for the change to appear (pnpm ship).')
    return 0
  }
  if (!mint) {
    console.error('usage: pnpm token:ca <mint> [--check] [--symbol=XYZ] [--force] [--trade=https://...] [--deploy] | --soon [--symbol=XYZ] | --clear')
    return 2
  }
  const result = await readMint(mint)
  if (!result.ok) {
    console.error(`${result.message} Nothing was written.`)
    return 1
  }
  const token = result.mint
  console.log(`mint             ${mint}`)
  console.log(`name             ${token.name ?? '(none on chain)'}`)
  console.log(`symbol           ${token.symbol ?? '(none on chain)'}`)
  console.log(`program          ${token.program === 'token-2022' ? 'Token-2022' : 'SPL Token'}`)
  console.log(`decimals         ${token.decimals}`)
  console.log(`supply           ${formatSupply(token.supply, token.decimals)} (${token.supply} base units)`)
  console.log(`mint authority   ${token.mintAuthority ?? 'none (the supply can never grow)'}`)
  console.log(`freeze authority ${token.freezeAuthority ?? 'none'}`)
  console.log(`metadata         ${token.metadataSource ?? 'none found'}`)
  console.log(`read from        ${new URL(RPC).host} at slot ${result.slot}`)

  const onChain = token.symbol?.replace(/^\$/, '').toUpperCase() ?? null
  const wanted = symbol ?? onChain
  const trade = option('trade')
  if (!wanted) {
    console.error('\nThe chain reports no symbol for this mint and none was given: pass --symbol=XYZ. Nothing was written.')
    return 1
  }
  if (onChain !== null && onChain !== wanted && !flag('force')) {
    console.error(`\nThe mint's symbol is ${token.symbol}, not ${wanted}. Nothing was written. Pass --symbol=${onChain} if that is the token, or --force to keep ${wanted}.`)
    return 1
  }
  if (trade && !/^https:\/\/[^\s]+$/.test(trade)) {
    console.error('\nThe trade link must start with https://. Nothing was written.')
    return 2
  }
  if (flag('check')) {
    if (onChain === null) console.log(`\nnote: the chain reports no symbol for this mint, so it could not be compared with ${wanted}.`)
    console.log('\ncheck only: nothing was written')
    return 0
  }
  write({ announce: true, symbol: wanted, address: mint, network: 'solana-mainnet', name: token.name ?? PROJECT_NAME, tokenProgram: token.program, decimals: token.decimals, supplyRaw: token.supply, mintAuthority: token.mintAuthority, freezeAuthority: token.freezeAuthority, tradeUrl: trade ?? null, updatedAt: new Date().toISOString() })
  if (flag('deploy')) return deploy() ? 0 : 1
  console.log('Rebuild and redeploy the site for the change to appear (pnpm ship).')
  return 0
}

process.exitCode = await main().catch((error) => {
  console.error(`Could not read Solana mainnet: ${error instanceof Error ? error.message : error}. Nothing was written.`)
  return 1
})
