import { describe, expect, it } from 'vitest'

import { ADAPTERS, LIVE_AVAILABLE } from '@/lib/execution/adapter'
import { formatCompact, formatPrice, formatUsd, withGroups } from '@/lib/format'
import { COMMANDS, filterCommands, resolveCommand } from '@/lib/nav'
import { decodeBase58, encodeBase58 } from '@/lib/solana/base58'

describe('command palette vocabulary', () => {
  it('resolves commands with and without arguments', () => {
    expect(resolveCommand('/radar')?.href).toBe('/radar')
    expect(resolveCommand('/radar AI Agents')?.href).toBe('/radar/ai-agents')
    expect(resolveCommand('markets ai agents')?.href).toBe('/markets/ai-agents')
    expect(resolveCommand('perps sol')?.href).toBe('/perps?m=SOL')
    expect(resolveCommand('/methodology')?.href).toBe('/methodology')
    expect(resolveCommand('/compare defi, memecoins')?.href).toBe('/radar/compare?ids=defi%2Cmemecoins')
    expect(resolveCommand('/agent why is DeFi up')?.href).toBe('/agent?q=why%20is%20DeFi%20up')
    expect(resolveCommand('/indices')?.href).toBe('/forge')
    expect(resolveCommand('/portfolio')?.href).toBe('/perps#account')
    expect(resolveCommand('/help')?.href).toBe('/docs#commands')
    expect(resolveCommand('/nope')).toBeNull()
    expect(resolveCommand('')).toBeNull()
  })

  it('filters by prefix or description and lists everything for an empty query', () => {
    expect(filterCommands('/').length).toBe(COMMANDS.length)
    expect(filterCommands('/ra')[0]?.name).toBe('/radar')
    for (const c of filterCommands('/ra')) expect((c.name + c.description).toLowerCase()).toMatch(/ra/)
    expect(filterCommands('perp').map((c) => c.name)).toContain('/perps')
    expect(filterCommands('index').map((c) => c.name)).toContain('/markets')
  })

  it('every command points at a route of the system', () => {
    for (const c of COMMANDS) expect(c.to('x')).toMatch(/^\//)
  })
})

describe('execution adapters', () => {
  it('describes both adapters and stays on paper unless the deployment opted into the venue', () => {
    expect(ADAPTERS.paper.live).toBe(false)
    expect(ADAPTERS.live.live).toBe(true)
    expect(ADAPTERS.live.requiresWallet).toBe(true)
    // tests/setup.ts clears NEXT_PUBLIC_NAVREOS_EXECUTION, so this is the default build
    expect(LIVE_AVAILABLE).toBe(false)
  })
})

describe('base58', () => {
  it('round-trips bytes and matches a known vector', () => {
    const bytes = new Uint8Array([0, 0, 1, 2, 3, 250, 251, 252, 253, 254, 255])
    expect(decodeBase58(encodeBase58(bytes))).toEqual(bytes)
    expect(encodeBase58(new TextEncoder().encode('hello'))).toBe('Cn8eVZg')
  })
})

describe('format', () => {
  it('prints money without exponents or false zeros', () => {
    expect(formatUsd(1234.5)).toBe('$1,235')
    expect(formatUsd(0.000012346)).toBe('$0.00001235')
    expect(formatUsd(2_500_000)).toBe('$2.50M')
    expect(formatUsd(null)).toBe('—')
    expect(formatPrice(0.002435)).toBe('0.002435')
    expect(formatPrice(57.59)).toBe('57.590')
    expect(formatCompact(9_200_000_000)).toBe('9.2B')
    expect(withGroups('1234567.89')).toBe('1,234,567.89')
  })
})
