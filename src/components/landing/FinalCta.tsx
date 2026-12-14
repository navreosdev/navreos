import Link from 'next/link'

import { DISCLAIMER } from '@/config/site'

export function FinalCta() {
  return (
    <section id="enter" className="relative overflow-hidden border-b border-line">
      <div className="grid-bg absolute inset-0 opacity-40" aria-hidden />
      <div className="relative mx-auto max-w-5xl px-4 py-24 text-center sm:px-6">
        <div className="label" data-reveal>
          § 08 · SIGNAL
        </div>
        <h2 className="display mt-4 text-[clamp(2rem,5.5vw,4.2rem)] leading-[0.95] text-ink" data-reveal="wipe">
          THE NEXT MARKET MOVEMENT
          <br />
          <span className="text-ph glow">STARTS WITH A SIGNAL.</span>
        </h2>
        <div className="mt-10" data-reveal data-delay="150">
          <Link href="/terminal" className="btn btn-solid text-base" data-testid="final-cta">
            ENTER NAVREOS
          </Link>
        </div>
        <p className="mx-auto mt-10 max-w-2xl text-[0.68rem] leading-relaxed text-mute" data-reveal data-delay="250">
          {DISCLAIMER}
        </p>
      </div>
    </section>
  )
}
