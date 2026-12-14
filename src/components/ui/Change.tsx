import clsx from 'clsx'

import { formatPct, toneOf } from '@/lib/format'

export function Change({ value, digits = 2, className }: { value: number | null | undefined; digits?: number; className?: string }) {
  const tone = toneOf(value)
  return <span className={clsx('num', tone, className)}>{formatPct(value, digits)}</span>
}
