'use client'

import clsx from 'clsx'
import { Activity, BookOpen, Boxes, CandlestickChart, Layers, LayoutGrid, Radar, ScrollText, Settings2, Star, Terminal } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { CA_SOON, LINKS, TOKEN, tokenState, tokenTicker, xHandle } from '@/config/token'
import { shortAddress } from '@/lib/format'
import { NAV } from '@/lib/nav'

import { XLogo } from './XLogo'

const ICONS = { '/terminal': LayoutGrid, '/radar': Radar, '/quant': Activity, '/forge': Boxes, '/markets': Layers, '/perps': CandlestickChart, '/agent': Terminal, '/watchlist': Star, '/settings': Settings2, '/methodology': ScrollText, '/docs': BookOpen } as const

export function Sidebar({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Terminal sections" className={clsx('flex flex-col gap-0.5 p-2', className)}>
      {NAV.map((item) => {
        const Icon = ICONS[item.href as keyof typeof ICONS]
        const active = pathname === item.href || (item.href !== '/terminal' && pathname.startsWith(item.href))
        return (
          <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={clsx('flex items-center gap-2.5 border-l-2 px-2.5 py-2 text-[0.68rem] tracking-[0.14em] transition-colors', active ? 'border-ph bg-ph/10 text-ph' : 'border-transparent text-dim hover:bg-ph/5 hover:text-ink')}>
            <Icon size={14} className="shrink-0" />
            <span className="truncate">{item.label}</span>
            <span className="ml-auto num text-[0.6rem] text-mute">{item.code}</span>
          </Link>
        )
      })}
      <div className="mt-4 px-2.5 text-[0.6rem] leading-relaxed text-mute">
        press <kbd>/</kbd> for commands
      </div>
      {tokenState() !== 'none' && (
        <Link href="/docs#token" onClick={onNavigate} className="mx-2.5 mt-3 flex items-center justify-between gap-2 border border-line px-2 py-1.5 text-[0.62rem] tracking-[0.12em] text-dim hover:border-ph2 hover:text-ink" data-testid="sidebar-token" title="The project token record">
          <span className="text-ph">{tokenTicker()}</span>
          <span className={clsx('num truncate', TOKEN.address ? 'text-ink' : 'text-amber')}>{TOKEN.address ? shortAddress(TOKEN.address, 4, 4) : CA_SOON}</span>
        </Link>
      )}
      {LINKS.x && (
        <a href={LINKS.x} target="_blank" rel="noreferrer" className="mx-2.5 mt-1.5 flex items-center gap-2 border border-line px-2 py-1.5 text-[0.62rem] tracking-[0.12em] text-dim hover:border-ph2 hover:text-ink" data-testid="sidebar-x" title="The official X account">
          <XLogo size={10} className="shrink-0" />
          <span className="truncate">{xHandle(LINKS.x) ?? 'X'}</span>
        </a>
      )}
    </nav>
  )
}
