'use client'

import { Menu, X } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'

import { SITE } from '@/config/site'
import { LINKS, tokenState, xHandle } from '@/config/token'

import { WalletButton } from './WalletButton'
import { XLogo } from './XLogo'

const SECTIONS = [
  { href: '#intelligence', label: 'INTELLIGENCE' },
  { href: '#indices', label: 'INDICES' },
  { href: '#narratives', label: 'NARRATIVES' },
  { href: '#how', label: 'PIPELINE' },
  { href: '#quant', label: 'QUANT' },
  ...(tokenState() === 'none' ? [] : [{ href: '#token', label: 'TOKEN' }]),
  { href: '/docs', label: 'DOCS' },
]

export function LandingNav() {
  const [open, setOpen] = useState(false)
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2" aria-label="NAVREOS">
          <Image src="/brand/logo-96.png" alt="" width={28} height={28} className="border border-line2" priority />
          <span className="display text-lg tracking-[0.2em] text-ph glow">NAVREOS</span>
        </Link>
        <nav className="ml-6 hidden items-center gap-5 text-[0.65rem] tracking-[0.18em] text-dim lg:flex" aria-label="Sections">
          {SECTIONS.map((l) => (
            <Link key={l.href} href={l.href} className="hover:text-ph">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/terminal" className="btn btn-sm btn-solid hidden sm:inline-flex" data-testid="nav-terminal">
            ENTER TERMINAL
          </Link>
          <WalletButton compact />
          {LINKS.x && (
            <a href={LINKS.x} target="_blank" rel="noreferrer" className="hidden h-8 w-8 items-center justify-center border border-line text-dim hover:border-ph2 hover:text-ph sm:inline-flex" aria-label={`${SITE.name} on X`} title={xHandle(LINKS.x) ?? 'X'} data-testid="nav-x">
              <XLogo size={13} />
            </a>
          )}
          <button type="button" className="text-mute hover:text-ph lg:hidden" onClick={() => setOpen((v) => !v)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-line bg-bg2 px-4 py-3 lg:hidden" aria-label="Sections">
          <ul className="space-y-2 text-xs tracking-[0.16em]">
            {SECTIONS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={() => setOpen(false)} className="block py-1 text-dim hover:text-ph">
                  {l.label}
                </Link>
              </li>
            ))}
            {LINKS.x && (
              <li>
                <a href={LINKS.x} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 py-1 text-dim hover:text-ph">
                  <XLogo size={11} /> {xHandle(LINKS.x) ?? 'X'}
                </a>
              </li>
            )}
            <li>
              <Link href="/terminal" onClick={() => setOpen(false)} className="btn btn-sm btn-solid mt-2">
                ENTER TERMINAL
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </header>
  )
}
