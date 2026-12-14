const STEPS = [
  { code: 'DISCOVER', text: 'The radar sweeps fourteen narratives and the assets mapped to them, reading price, volume, attention and venue activity from public sources.' },
  { code: 'ANALYZE', text: 'The quant engine scores each narrative 0–100 with a published weighted model, classifies its state and measures cohesion, volatility and flow.' },
  { code: 'CONSTRUCT', text: 'The index engine turns each narrative into a published basket: weights, caps, eligibility and a rebalancing schedule, with every composition change recorded.' },
  { code: 'TRADE', text: 'Index Markets open one perpetual per basket: paper execution at the index mark today, a Solana venue adapter when one lists baskets; single assets trade on Pacifica.' },
]

/** An animated horizontal pipeline: nodes light up in sequence, the connectors flow left to right. */
export function HowItWorks() {
  return (
    <section id="how" className="border-b border-line">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="label" data-reveal>
          § 05 · HOW IT WORKS
        </div>
        <h2 className="display mt-3 text-[clamp(2rem,5vw,3.6rem)] text-ink" data-reveal="wipe">
          ONE PIPELINE, <span className="text-ph">FOUR MACHINES.</span>
        </h2>
        <div className="relative mt-10 grid gap-6 lg:grid-cols-4 lg:gap-0" data-reveal>
          {STEPS.map((s, i) => (
            <div key={s.code} className="relative lg:pr-10">
              <div className="frame flex h-full flex-col gap-3 p-4">
                <div className="flex items-center gap-3">
                  <span className="pipe-node flex h-9 w-9 items-center justify-center border border-ph2 num text-xs text-ph" style={{ animationDelay: `${i * 900}ms` }}>
                    0{i + 1}
                  </span>
                  <span className="display text-xl text-ink">{s.code}</span>
                </div>
                <p className="text-xs leading-relaxed text-dim">{s.text}</p>
              </div>
              {i < STEPS.length - 1 && (
                <svg className="pipe-link absolute right-0 top-1/2 hidden h-4 w-10 -translate-y-1/2 lg:block" viewBox="0 0 40 16" aria-hidden style={{ animationDelay: `${i * 900 + 450}ms` }}>
                  <line x1="0" y1="8" x2="32" y2="8" stroke="var(--color-ph2)" strokeWidth="1.5" strokeDasharray="4 4" className="pipe-dash" />
                  <polygon points="32,3 40,8 32,13" fill="var(--color-ph)" />
                </svg>
              )}
              {i < STEPS.length - 1 && <div className="mx-auto h-6 w-px border-l border-dashed border-ph2 lg:hidden" aria-hidden />}
            </div>
          ))}
        </div>
        <style>{`.pipe-node{animation:pipeNode 3.6s ease-in-out infinite}@keyframes pipeNode{0%,22%{background:transparent;box-shadow:none}8%{background:var(--color-ph);color:var(--color-bg);box-shadow:var(--shadow-glow)}}.pipe-dash{animation:pipeDash 1.2s linear infinite}@keyframes pipeDash{to{stroke-dashoffset:-16}}@media (prefers-reduced-motion:reduce){.pipe-node,.pipe-dash{animation:none}}`}</style>
      </div>
    </section>
  )
}
