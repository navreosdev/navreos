import clsx from 'clsx'

export type LedTone = 'ph' | 'amber' | 'red' | 'off'

export function Led({ tone = 'ph', pulse = false, className }: { tone?: LedTone; pulse?: boolean; className?: string }) {
  return <span aria-hidden className={clsx('led', tone === 'amber' && 'led-amber', tone === 'red' && 'led-red', tone === 'off' && 'led-off', pulse && 'pulse-led', className)} />
}

export const toneForState = (state: string | null | undefined): LedTone => (state === 'live' || state === 'open' || state === 'connected' ? 'ph' : state === 'stale' || state === 'sample' || state === 'connecting' || state === 'reconnecting' ? 'amber' : state === 'off' || state === 'error' ? 'red' : 'off')
