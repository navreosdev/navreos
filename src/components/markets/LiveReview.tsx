'use client'

import clsx from 'clsx'
import { AlertTriangle } from 'lucide-react'
import { useCallback, useState } from 'react'

import { Modal } from '@/components/ui/Modal'
import { Tag } from '@/components/ui/Tag'
import { useNow } from '@/hooks/use-clock'
import { signAndSend, type LivePlan } from '@/lib/execution/adapter'
import { refreshLiveAccount } from '@/lib/execution/pacifica/account'
import { syslog } from '@/lib/syslog'

/**
 * The review-then-sign step every live request goes through: the plan's figures, its warnings, the exact
 * text the wallet will show, then one button that opens the wallet. The result (the venue's own words when it
 * refuses) stays on screen until the next request.
 */
export interface LiveSubmit {
  plan: LivePlan | null
  busy: boolean
  result: { ok: boolean; text: string; at: number } | null
  open: (plan: LivePlan) => void
  /** Shows why nothing could be planned, where the button was pressed. */
  reject: (reason: string) => void
  close: () => void
  sign: (address: string) => void
}

export function useLiveSubmit(): LiveSubmit {
  const [plan, setPlan] = useState<LivePlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<LiveSubmit['result']>(null)
  const open = useCallback((p: LivePlan) => {
    setResult(null)
    setPlan(p)
  }, [])
  const reject = useCallback((reason: string) => setResult({ ok: false, text: `${reason} Nothing was sent.`, at: Date.now() }), [])
  const close = useCallback(() => setPlan(null), [])
  const sign = useCallback(
    (address: string) => {
      if (!plan) return
      setBusy(true)
      signAndSend(plan, address)
        .then((r) => {
          const text = r.ok ? `Pacifica accepted: ${plan.summary}.` : `Pacifica refused: ${r.message.replace(/^Pacifica: /, '')}`
          setResult({ ok: r.ok, text, at: Date.now() })
          syslog('wallet', `live ${plan.operation} ${r.ok ? 'accepted' : `refused (${r.status})`}: ${plan.summary}`)
          if (r.ok) {
            setPlan(null)
            void refreshLiveAccount()
          }
        })
        .catch((e: unknown) => {
          const text = e instanceof Error ? e.message : 'The wallet did not sign.'
          setResult({ ok: false, text: /reject|denied|declin|cancel/i.test(text) ? 'Signing was declined in the wallet. Nothing was sent.' : `${text} Nothing was sent.`, at: Date.now() })
          syslog('wallet', `live ${plan.operation} not sent: ${text}`)
        })
        .finally(() => setBusy(false))
    },
    [plan],
  )
  return { plan, busy, result, open, reject, close, sign }
}

export function LiveReview({ submit, address }: { submit: LiveSubmit; address: string | null }) {
  const { plan, busy, close, sign } = submit
  const now = useNow()
  const secondsLeft = plan && now > 0 ? Math.max(0, Math.round((plan.header.timestamp + plan.header.expiry_window - now) / 1000)) : 30
  return (
    <Modal open={plan !== null} onClose={() => !busy && close()} title={plan?.title ?? 'review'} code="SIG">
      {plan && (
        <div className="space-y-3 text-xs" data-testid="live-review">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="red">LIVE · PACIFICA</Tag>
            <span className="text-ink">{plan.summary}</span>
          </div>
          <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-[0.68rem]" data-testid="live-review-lines">
            {plan.lines.map((l) => (
              <LineRow key={l.label} label={l.label} value={l.value} hint={l.hint} />
            ))}
          </dl>
          {plan.warnings.length > 0 && (
            <ul className="space-y-1 border border-amber/50 bg-amber/5 p-2 text-[0.66rem] text-amber" data-testid="live-review-warnings">
              {plan.warnings.map((w) => (
                <li key={w} className="flex items-start gap-2">
                  <AlertTriangle size={12} className="mt-0.5 shrink-0" /> <span>{w}</span>
                </li>
              ))}
            </ul>
          )}
          <div>
            <div className="label mb-1">message the wallet signs</div>
            <pre className="num max-h-40 overflow-auto whitespace-pre-wrap break-all border border-line bg-bg p-2 text-[0.64rem] text-ink" data-testid="live-message">
              {plan.message}
            </pre>
            <div className="mt-1 text-[0.62rem] text-mute">
              Posted to {plan.endpoint} as {address ?? '—'}. Pacifica accepts the signature for {Math.round(plan.header.expiry_window / 1000)} s after it was built{secondsLeft < 10 ? ` (${secondsLeft} s left; rebuild if it expires)` : ''}. Signing costs no network fee; it is an instruction to the venue, not a Solana transaction.
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={clsx('btn', 'btn-red')} onClick={() => address && sign(address)} disabled={busy || !address} data-testid="live-sign">
              {busy ? 'waiting for the wallet' : 'sign in wallet and send'}
            </button>
            <button type="button" className="btn" onClick={close} disabled={busy}>
              cancel
            </button>
          </div>
          {submit.result && !submit.result.ok && (
            <div className="text-[0.66rem] text-red" role="alert">
              {submit.result.text}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

function LineRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <>
      <dt className="text-mute">{label}</dt>
      <dd className="text-ink">
        {value}
        {hint && <div className="text-[0.6rem] text-mute">{hint}</div>}
      </dd>
    </>
  )
}
