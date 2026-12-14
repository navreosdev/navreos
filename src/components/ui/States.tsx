import type { ReactNode } from 'react'

export function Empty({ title = 'NO DATA', children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-32 flex-col items-center justify-center gap-2 border border-dashed border-line p-6 text-center">
      <div className="label">{title}</div>
      {children && <div className="max-w-md text-xs text-dim">{children}</div>}
    </div>
  )
}

export function ErrorBox({ title = 'READ FAILED', children }: { title?: string; children?: ReactNode }) {
  return (
    <div role="alert" className="flex min-h-32 flex-col items-center justify-center gap-2 border border-red/60 bg-red/5 p-6 text-center">
      <div className="label text-red">{title}</div>
      {children && <div className="max-w-md text-xs text-dim">{children}</div>}
    </div>
  )
}

export function Loading({ label = 'READING' }: { label?: string }) {
  return (
    <div className="flex min-h-32 items-center justify-center p-6" aria-busy="true" aria-live="polite">
      <span className="label cursor">{label}</span>
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'ph' | 'amber' | 'red' | 'ink' }) {
  const color = tone === 'ph' ? 'text-ph' : tone === 'amber' ? 'text-amber' : tone === 'red' ? 'text-red' : 'text-ink'
  return (
    <div className="min-w-0">
      <div className="label">{label}</div>
      <div className={`num mt-1 text-lg leading-none ${color}`}>{value}</div>
      {sub && <div className="mt-1 text-[0.7rem] text-mute">{sub}</div>}
    </div>
  )
}
