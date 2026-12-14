import { describe, expect, it } from 'vitest'

import { parseLinks, parseTokenRecord, siteLinks, tokenState, xHandle } from '@/config/token'

describe('published links', () => {
  it('keeps only https addresses', () => {
    const l = parseLinks({ x: 'https://x.com/NavreOS', telegram: 'http://t.me/navreos', discord: '', github: 42 })
    expect(l).toEqual({ x: 'https://x.com/NavreOS', telegram: null, discord: null, github: null })
    expect(parseLinks(null)).toEqual({ x: null, telegram: null, discord: null, github: null })
  })

  it('reads the handle out of an X address', () => {
    expect(xHandle('https://x.com/NavreOS')).toBe('@NavreOS')
    expect(xHandle('https://twitter.com/NavreOS/')).toBe('@NavreOS')
    expect(xHandle('https://x.com/NavreOS/status/123')).toBe('@NavreOS')
    expect(xHandle('https://example.com/NavreOS')).toBeNull()
    expect(xHandle('https://x.com/')).toBeNull()
    expect(xHandle('https://x.com/a-name-with-dashes')).toBeNull()
    expect(xHandle(null)).toBeNull()
  })

  it('lists the links a screen prints, in order, with their text', () => {
    expect(siteLinks({ x: 'https://x.com/NavreOS', telegram: null, discord: null, github: 'https://github.com/navreos/' })).toEqual([
      { id: 'x', label: 'X', text: '@NavreOS', url: 'https://x.com/NavreOS' },
      { id: 'github', label: 'GitHub', text: 'github.com/navreos', url: 'https://github.com/navreos/' },
    ])
    expect(siteLinks({ x: null, telegram: null, discord: null, github: null })).toEqual([])
  })

  it('the repository record publishes the X account', async () => {
    const { LINKS } = await import('@/config/token')
    expect(LINKS.x).toBe('https://x.com/NavreOS')
    expect(xHandle(LINKS.x)).toBe('@NavreOS')
  })
})

describe('token record', () => {
  it('says soon until an address is recorded, and refuses a malformed address', () => {
    const soon = parseTokenRecord({ announce: true, symbol: '$navre', address: null })
    expect(soon.symbol).toBe('NAVRE')
    expect(tokenState(soon)).toBe('soon')
    const bad = parseTokenRecord({ announce: true, symbol: 'NAVRE', address: '0xnot-a-mint' })
    expect(bad.address).toBeNull()
    expect(tokenState(bad)).toBe('soon')
    expect(tokenState(parseTokenRecord({ announce: false, symbol: 'NAVRE' }))).toBe('none')
  })
})
