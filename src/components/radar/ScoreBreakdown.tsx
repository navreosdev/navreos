import { Meter } from '@/components/ui/Meter'
import type { NarrativeScore } from '@/lib/narrative-engine/types'

/** The transparency table: every component's value, requested and applied weight, raw measurement and formula note. */
export function ScoreBreakdown({ narrative, notes = true }: { narrative: NarrativeScore; notes?: boolean }) {
  const parts = narrative.components.filter((c) => c.value !== null)
  return (
    <div className="overflow-x-auto">
      <table className="tbl w-full text-[0.7rem]" data-testid="score-breakdown">
        <thead>
          <tr>
            <th className="text-left">component</th>
            <th className="text-left">value</th>
            <th className="r">weight</th>
            <th className="r">applied</th>
            <th className="r">raw</th>
            <th className="text-left">source</th>
          </tr>
        </thead>
        <tbody>
          {narrative.components.map((c) => (
            <tr key={c.key}>
              <td className="text-ink">{c.label}</td>
              <td className="min-w-36">
                <div className="flex items-center gap-2">
                  <Meter value={c.value} className="w-20" />
                  <span className="num">{c.value === null ? 'n/a' : c.value.toFixed(1)}</span>
                </div>
              </td>
              <td className="r num">{c.weight.toFixed(0)}%</td>
              <td className={`r num ${c.applied !== c.weight ? 'text-amber' : ''}`}>{c.applied.toFixed(1)}%</td>
              <td className="r num" title={c.unit}>
                {c.raw === null ? '—' : c.raw.toFixed(3)} <span className="text-mute">{c.raw === null ? '' : c.unit}</span>
              </td>
              <td className="min-w-[11rem] whitespace-normal text-mute">{c.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 num text-[0.68rem] text-dim" data-testid="score-formula">
        score = {parts.map((c) => `${(c.applied / 100).toFixed(3)} × ${(c.value as number).toFixed(1)}`).join(' + ')} = <span className="text-ph">{narrative.score.toFixed(1)}</span>
      </div>
      {notes && (
        <dl className="mt-3 space-y-1.5 text-[0.68rem] leading-relaxed">
          {narrative.components.map((c) => (
            <div key={c.key} className="grid gap-1 sm:grid-cols-[9rem_1fr]">
              <dt className="text-mute">{c.label}</dt>
              <dd className="text-dim">{c.note}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
