import clsx from 'clsx'

/** A thin bar: 0–100. Tone follows the value unless given. */
export function Meter({ value, tone, className, label }: { value: number | null; tone?: 'ph' | 'amber' | 'red'; className?: string; label?: string }) {
  const v = value === null ? 0 : Math.max(0, Math.min(100, value))
  const t = tone ?? (value === null ? 'red' : v >= 60 ? 'ph' : v >= 40 ? 'amber' : 'red')
  return (
    <span role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value ?? undefined} aria-label={label} className={clsx('meter block', t === 'amber' && 'meter-amber', t === 'red' && 'meter-red', className)}>
      <i style={{ width: `${Math.round(v)}%` }} />
    </span>
  )
}

/** Segmented LED bar, ten cells. */
export function Cells({ value, count = 10, className }: { value: number | null; count?: number; className?: string }) {
  const lit = value === null ? 0 : Math.round((Math.max(0, Math.min(100, value)) / 100) * count)
  return (
    <span className={clsx('inline-flex gap-[2px]', className)} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className={clsx('block h-2.5 w-1.5', i < lit ? (i >= count * 0.8 ? 'bg-ph' : i >= count * 0.5 ? 'bg-ph2' : 'bg-amber') : 'bg-line')} />
      ))}
    </span>
  )
}
