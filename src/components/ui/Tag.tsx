import clsx from 'clsx'
import type { ReactNode } from 'react'

export function Tag({ tone = 'mute', children, className, title }: { tone?: 'mute' | 'ph' | 'amber' | 'red'; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={clsx('tag', tone === 'ph' && 'tag-ph', tone === 'amber' && 'tag-amber', tone === 'red' && 'tag-red', className)}>
      {children}
    </span>
  )
}

export function ClassTag({ value }: { value: string }) {
  const tone = value === 'STRONG' || value === 'ACCELERATING' ? 'ph' : value === 'EMERGING' ? 'amber' : value === 'DECLINING' ? 'red' : 'mute'
  return <Tag tone={tone}>{value}</Tag>
}

export function SourceTag({ state, label }: { state: 'live' | 'stale' | 'sample' | 'off' | 'loading'; label?: string }) {
  const tone = state === 'live' ? 'ph' : state === 'off' ? 'red' : state === 'loading' ? 'mute' : 'amber'
  const text = state === 'sample' ? 'SAMPLE DATA' : state === 'stale' ? 'STALE' : state === 'loading' ? 'LOADING' : state === 'off' ? 'OFFLINE' : 'LIVE'
  return (
    <Tag tone={tone} title={label}>
      <span className={state === 'live' ? 'led' : state === 'off' ? 'led led-red' : 'led led-amber'} aria-hidden />
      {text}
    </Tag>
  )
}
