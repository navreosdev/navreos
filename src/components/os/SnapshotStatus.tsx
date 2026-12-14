'use client'

import { RefreshCw } from 'lucide-react'

import { SourceTag } from '@/components/ui/Tag'
import { useNow } from '@/hooks/use-clock'
import { useSnapshot } from '@/hooks/use-snapshot'
import { formatAge, formatStamp } from '@/lib/format'

/** Where the numbers on the screen come from and how old they are, with a refresh control. */
export function SnapshotStatus({ compact = false }: { compact?: boolean }) {
  const { snapshot, error, loading, refresh } = useSnapshot()
  const now = useNow()
  if (loading) return <SourceTag state="loading" />
  if (!snapshot) return <SourceTag state="off" label={error ?? 'snapshot unavailable'} />
  const markets = snapshot.sources.find((s) => s.id === 'markets')
  const state = snapshot.sample ? 'sample' : (markets?.state ?? 'live')
  return (
    <div className="flex flex-wrap items-center gap-2 text-[0.65rem] text-mute" data-testid="snapshot-status">
      <SourceTag state={state} label={markets?.note ?? markets?.label} />
      {!compact && (
        <span suppressHydrationWarning>
          data {now ? formatAge(snapshot.dataAsOf, now) : '…'} old · {formatStamp(snapshot.dataAsOf)}
        </span>
      )}
      <button type="button" className="btn btn-sm" onClick={() => void refresh()} title="Re-read the snapshot">
        <RefreshCw size={11} /> REFRESH
      </button>
    </div>
  )
}
