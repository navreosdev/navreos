'use client'

import { X } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'

import { useIndexPaperTicker } from '@/hooks/use-index-paper-ticker'
import { usePaperTicker } from '@/hooks/use-paper-ticker'

import { CommandPalette } from './CommandPalette'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

/** The terminal workstation: top bar, left sidebar (a drawer on small screens), the page, and the command palette. */
export function OsShell({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState(false)
  usePaperTicker()
  useIndexPaperTicker()
  useEffect(() => {
    try {
      sessionStorage.setItem('navreos:booted', '1')
    } catch {
      // storage refused
    }
  }, [])
  return (
    <div className="flex h-dvh flex-col">
      <TopBar onMenu={() => setMenu(true)} />
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-52 shrink-0 border-r border-line bg-bg2/60 lg:block">
          <Sidebar />
        </aside>
        {menu && (
          <div className="fixed inset-0 z-40 flex lg:hidden" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && setMenu(false)}>
            <div className="window-in flex w-64 flex-col border-r border-line bg-bg2" role="dialog" aria-label="Navigation">
              <div className="frame-head">
                <b>NAV</b>
                <span>sections</span>
                <button type="button" className="ml-auto text-mute hover:text-ph" onClick={() => setMenu(false)} aria-label="Close navigation">
                  <X size={14} />
                </button>
              </div>
              <Sidebar onNavigate={() => setMenu(false)} />
              <div className="mt-auto p-3 text-[0.62rem] text-mute">
                <Link href="/" className="hover:text-ph">
                  ← landing page
                </Link>
              </div>
            </div>
            <div className="flex-1 bg-bg/70" />
          </div>
        )}
        <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden" id="workspace">
          {children}
        </main>
      </div>
      <CommandPalette />
    </div>
  )
}
