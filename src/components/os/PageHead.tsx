import type { ReactNode } from 'react'

/** The heading strip of an OS screen: panel code, title in the display face, a sentence, and status on the right. */
export function PageHead({ code, title, sub, right }: { code: string; title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line pb-3">
      <div className="min-w-0">
        <div className="label">
          <span className="text-ph">{code}</span> · navreos quant system
        </div>
        <h1 className="display mt-1 text-2xl text-ink sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-dim">{sub}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  )
}
