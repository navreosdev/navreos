'use client'

import Link from 'next/link'

import { Loading } from '@/components/ui/States'
import { useNow } from '@/hooks/use-clock'
import { useIndexMarkets } from '@/hooks/use-index-markets'
import { formatAge, formatStamp } from '@/lib/format'

import { EngineLine, FreshnessTag, ModeBanner } from './shared'

/** Data freshness, live: what every index rests on right now, and when it last rebalanced. */
export function MethodologyLive() {
  const { markets, engine, error, loading } = useIndexMarkets()
  const now = useNow()
  if (loading && markets.length === 0) return <Loading label="READING THE ENGINE" />
  if (error && markets.length === 0) return <p className="text-xs text-red">{error}</p>
  return (
    <div className="space-y-2" data-testid="methodology-live">
      <ModeBanner engine={engine} />
      <div className="overflow-x-auto">
        <table className="tbl w-full text-[0.66rem]">
          <thead>
            <tr>
              <th className="text-left">index</th>
              <th className="text-left">freshness</th>
              <th className="r">prices as of</th>
              <th className="r">eligible</th>
              <th className="r">last rebalance</th>
              <th className="r">next scheduled</th>
              <th className="r">version</th>
            </tr>
          </thead>
          <tbody>
            {markets.map((m) => (
              <tr key={m.id}>
                <td>
                  <Link href={`/markets/${m.id}`} className="text-ink hover:text-ph">
                    {m.name}
                  </Link>
                </td>
                <td>
                  <FreshnessTag freshness={m.freshness} status={m.status} title={m.notes.join(' · ') || undefined} />
                </td>
                <td className="r num" suppressHydrationWarning>
                  {m.asOf !== null && now > 0 ? `${formatAge(m.asOf, now)} ago` : '—'}
                </td>
                <td className="r num">
                  {m.eligibleCount}/{m.assetCount}
                </td>
                <td className="r num">{m.lastRebalanceAt ? formatStamp(m.lastRebalanceAt) : '—'}</td>
                <td className="r num">{m.nextRebalanceAt ? formatStamp(m.nextRebalanceAt) : '—'}</td>
                <td className="r num">v{m.version}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <EngineLine engine={engine} now={now} />
    </div>
  )
}
