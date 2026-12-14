import clsx from 'clsx'

interface SparklineProps {
  values: number[]
  width?: number
  height?: number
  className?: string
  /** Colour by first-to-last direction when not set. */
  tone?: 'ph' | 'red' | 'mute' | 'amber'
  fill?: boolean
  strokeWidth?: number
}

/** A small line, coordinates rounded so the server and the browser print the same bytes. */
export function Sparkline({ values, width = 96, height = 28, className, tone, fill = false, strokeWidth = 1.25 }: SparklineProps) {
  if (values.length < 2) return <svg width={width} height={height} className={className} aria-hidden />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => {
    const x = Math.round((i / (values.length - 1)) * (width - 2) * 100) / 100 + 1
    const y = Math.round((height - 2 - ((v - min) / span) * (height - 4)) * 100) / 100 + 1
    return `${x},${y}`
  })
  const t = tone ?? ((values[values.length - 1] as number) >= (values[0] as number) ? 'ph' : 'red')
  const color = t === 'ph' ? 'var(--color-ph)' : t === 'red' ? 'var(--color-red)' : t === 'amber' ? 'var(--color-amber)' : 'var(--color-mute)'
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={clsx('shrink-0', className)} aria-hidden>
      {fill && <polygon points={`1,${height - 1} ${pts.join(' ')} ${width - 1},${height - 1}`} fill={color} opacity={0.12} />}
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}
