'use client'

import { Menu, Terminal } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Led, toneForState } from '@/components/ui/Led'
import { SOLANA } from '@/config/site'
import { useNow } from '@/hooks/use-clock'
import { usePerps } from '@/hooks/use-perps'
import { useSnapshot } from '@/hooks/use-snapshot'
import { useSolanaStatus } from '@/hooks/use-solana'
import { formatClock } from '@/lib/format'

import { openPalette } from './CommandPalette'
import { WalletButton } from './WalletButton'

interface Health {
  ai: { engine: 'anthropic' | 'gateway' | 'limited' }
  execution: { mode: 'paper' | 'pacifica' }
}

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const now = useNow()
  const { snapshot, error } = useSnapshot()
  const perps = usePerps()
  const { status: sol, error: solError } = useSolanaStatus()
  const [health, setHealth] = useState<Health | null>(null)
  useEffect(() => {
    let alive = true
    const load = () =>
      fetch('/api/health', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((h: Health | null) => alive && h && setHealth(h))
        .catch(() => {})
    void load()
    const t = setInterval(load, 60_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])
  const dataState = error && !snapshot ? 'off' : snapshot ? (snapshot.sample ? 'sample' : (snapshot.sources.find((s) => s.id === 'markets')?.state ?? 'live')) : 'loading'
  const venueState = perps.state === 'loading' ? 'loading' : perps.streamStatus === 'open' ? 'live' : perps.state
  const aiTone = health ? (health.ai.engine === 'limited' ? 'amber' : 'ph') : 'off'
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-bg2/90 px-3 backdrop-blur-sm">
      <button type="button" onClick={onMenu} className="text-mute hover:text-ph lg:hidden" aria-label="Open navigation">
        <Menu size={18} />
      </button>
      <Link href="/" className="flex items-center gap-2" aria-label="NAVREOS home">
        <Image src="/brand/logo-96.png" alt="" width={24} height={24} className="border border-line2" priority />
        <span className="display text-base tracking-[0.2em] text-ph glow">NAVREOS</span>
        <span className="hidden text-[0.6rem] tracking-[0.2em] text-mute sm:inline">QUANT SYSTEM v1.0</span>
      </Link>
      <div className="ml-2 hidden items-center gap-3 text-[0.62rem] tracking-[0.14em] text-mute md:flex" data-testid="status-leds">
        <span className="flex items-center gap-1.5" title={snapshot ? `market data ${dataState}` : 'market data loading'}>
          <Led tone={toneForState(dataState)} pulse={dataState === 'loading'} /> DATA
        </span>
        <span className="flex items-center gap-1.5" title={sol ? `slot ${sol.slot} · ${sol.tps} tps · ${sol.rpcLabel}` : solError ?? 'reading'}>
          <Led tone={sol ? (sol.stale ? 'amber' : 'ph') : solError ? 'red' : 'off'} /> SOL
        </span>
        <span className="flex items-center gap-1.5" title={`venue ${venueState}, stream ${perps.streamStatus}`}>
          <Led tone={toneForState(venueState)} pulse={perps.streamStatus === 'connecting'} /> VENUE
        </span>
        <span className="flex items-center gap-1.5" title={health ? `agent: ${health.ai.engine}` : 'agent'}>
          <Led tone={aiTone} /> AI
        </span>
      </div>
      <div className="ml-auto flex items-center gap-3">
        <span className="hidden text-[0.62rem] tracking-[0.14em] text-dim lg:inline" data-testid="network-label">
          {SOLANA.network === 'devnet' ? 'SOLANA DEVNET' : 'SOLANA MAINNET'}
          {sol && <span className="text-mute"> · SLOT {sol.slot.toLocaleString('en-US')}</span>}
        </span>
        <span className="num text-xs text-ph" data-testid="utc-clock" suppressHydrationWarning>
          {now ? formatClock(now) : '--:--:--'} <span className="text-mute">UTC</span>
        </span>
        <button type="button" onClick={openPalette} className="btn btn-sm hidden sm:inline-flex" title="Command palette ( / )">
          <Terminal size={12} /> CMD
        </button>
        <WalletButton compact />
      </div>
    </header>
  )
}
