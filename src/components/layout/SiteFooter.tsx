import Image from 'next/image'
import Link from 'next/link'

import { DISCLAIMER, SITE, SOURCES } from '@/config/site'
import { siteLinks, TOKEN, tokenState, tokenStatusText, tokenTicker } from '@/config/token'
import { NAV } from '@/lib/nav'

import { XLogo } from './XLogo'

export function SiteFooter() {
  return (
    <footer id="footer" className="bg-bg2/60">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <Image src="/brand/logo-96.png" alt="NAVREOS mascot" width={40} height={40} className="border border-line2" />
            <div>
              <div className="display text-xl tracking-[0.2em] text-ph">NAVREOS</div>
              <div className="text-[0.62rem] tracking-[0.2em] text-mute">AI NARRATIVE INTELLIGENCE · PERPS · SOLANA</div>
            </div>
          </div>
          <p className="mt-4 max-w-md text-xs leading-relaxed text-dim">{SITE.philosophy} {SITE.secondary}</p>
          <p className="mt-4 max-w-md text-[0.65rem] leading-relaxed text-mute">{DISCLAIMER}</p>
        </div>
        <div>
          <div className="label">system</div>
          <ul className="mt-3 space-y-1.5 text-xs">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className="text-dim hover:text-ph">
                  <span className="num text-mute">{n.code}</span> {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="label">data sources</div>
          <ul className="mt-3 space-y-1.5 text-xs text-dim">
            <li>{SOURCES.coingecko.name} · market rows, categories, trending</li>
            <li>{SOURCES.defillama.name} · daily price history, value locked per protocol and chain</li>
            <li>{SOURCES.pacifica.name} · perpetual markets on Solana</li>
            <li>{SOURCES.solana.name} · network status</li>
          </ul>
          <div className="label mt-6">execution</div>
          <p className="mt-2 text-xs text-dim">Paper trading in your browser by default. LIVE orders go to Pacifica only after your wallet signs the exact request shown in the review; nothing is sent without that approval.</p>
          {tokenState() !== 'none' && (
            <>
              <div className="label mt-6">token</div>
              <p className="mt-2 text-xs text-dim" data-testid="footer-token">
                <Link href="/#token" className="text-ph hover:underline">
                  {tokenTicker()}
                </Link>{' '}
                · <span className={TOKEN.address ? 'num break-all text-ink' : 'text-amber'}>{tokenStatusText()}</span>
              </p>
            </>
          )}
          {siteLinks().length > 0 && (
            <>
              <div className="label mt-6">links</div>
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs" data-testid="footer-links">
                {siteLinks().map((l) => (
                  <li key={l.id}>
                    <a href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-dim hover:text-ph" data-testid={`footer-${l.id}`}>
                      {l.id === 'x' ? <XLogo size={11} /> : <span>{l.label}</span>}
                      <span className="text-ink">{l.text}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
      <div className="border-t border-line px-4 py-3 text-center text-[0.62rem] tracking-[0.2em] text-mute">NAVREOS QUANT SYSTEM v{SITE.version} · END OF TRANSMISSION</div>
    </footer>
  )
}
