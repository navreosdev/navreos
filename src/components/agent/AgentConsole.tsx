'use client'

import clsx from 'clsx'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { Tag } from '@/components/ui/Tag'
import { Typed } from '@/components/ui/Typed'
import { formatStamp } from '@/lib/format'
import { serializeWeights } from '@/lib/narrative-engine/weights'
import { useSettings } from '@/stores/settings'

interface Status {
  engine: 'anthropic' | 'gateway' | 'limited'
  model: string | null
  label: string
  dailyCapUsd: number
  /** Null when the spending ledger could not be read (the agent then pauses in limited mode). */
  spentTodayUsd: number | null
}

interface Message {
  id: number
  role: 'user' | 'assistant'
  text: string
  engine?: string
  dataAsOf?: number
  sample?: boolean
  usd?: number
  fresh?: boolean
}

const QUICK = ['analyze AI AGENTS', 'compare DEFI and MEMECOINS', 'which narratives are weakening', 'market structure', 'explain the score', 'funding and open interest']

/** The AI Quant Agent: a terminal conversation grounded in the current snapshot. */
export function AgentConsole() {
  const params = useSearchParams()
  const router = useRouter()
  const weights = useSettings((s) => s.weights)
  const [status, setStatus] = useState<Status | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const seq = useRef(0)

  useEffect(() => {
    fetch('/api/agent', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: Status | null) => s && setStatus(s))
      .catch(() => {})
  }, [])

  const ask = (question: string) => {
    const q = question.trim()
    if (!q || busy) return
    seq.current += 1
    const userMessage: Message = { id: seq.current, role: 'user', text: q }
    const history = messages.slice(-8).map((m) => ({ role: m.role, content: m.text }))
    setMessages((m) => [...m, userMessage])
    setText('')
    setBusy(true)
    setError(null)
    fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q, history, weights: serializeWeights(weights) }) })
      .then(async (r) => {
        const j = (await r.json()) as { text?: string; engine?: string; dataAsOf?: number; sample?: boolean; usage?: { usd: number } | null; error?: string }
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`)
        seq.current += 1
        setMessages((m) => [...m, { id: seq.current, role: 'assistant', text: j.text ?? '', engine: j.engine, dataAsOf: j.dataAsOf, sample: j.sample, usd: j.usage?.usd, fresh: true }])
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'the agent could not answer'))
      .finally(() => setBusy(false))
  }

  // ?q= from the command palette or a narrative screen: ask once, then clear it from the address.
  const urlQ = params.get('q')
  const askRef = useRef(ask)
  useEffect(() => {
    askRef.current = ask
  })
  useEffect(() => {
    if (!urlQ) return
    const t = setTimeout(() => {
      askRef.current(urlQ)
      router.replace('/agent')
    }, 0)
    return () => clearTimeout(t)
  }, [urlQ, router])

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [messages, busy])

  const limited = !status || status.engine === 'limited'
  return (
    <div className="flex h-full min-h-[calc(100dvh-3rem)] flex-col p-3 sm:p-4" data-testid="agent">
      <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-line pb-3">
        <div>
          <div className="label">
            <span className="text-ph">06</span> · ai quant agent
          </div>
          <h1 className="display mt-1 text-2xl text-ink">QUANT AGENT</h1>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-[0.65rem] text-mute">
          {status ? <Tag tone={limited ? 'amber' : 'ph'}>{limited ? 'LIMITED ANALYSIS MODE' : status.label}</Tag> : <Tag>CHECKING ENGINE</Tag>}
          {status && !limited && (
            <span className="num" data-testid="agent-spend">
              spent today {status.spentTodayUsd === null ? 'unreadable' : `$${status.spentTodayUsd.toFixed(4)}`} / cap ${status.dailyCapUsd.toFixed(2)}
            </span>
          )}
        </div>
      </div>
      <p className="mb-3 max-w-3xl text-[0.68rem] leading-relaxed text-dim">
        The agent reasons only from the current snapshot: scores, components, horizons, correlation and the venue list, stamped with the data time. It never invents a figure. {limited ? 'Without a model path it answers a fixed set of question shapes deterministically; an Anthropic key, or the Vercel AI Gateway on Vercel, enables free-form analysis.' : `Answers come from Claude (${status.engine === 'gateway' ? 'through the Vercel AI Gateway' : 'through the Anthropic API'}) with the snapshot as its only evidence; a daily spending cap, read back from the ledger, pauses the model path when reached.`}
      </p>
      <div ref={log} className="frame min-h-0 flex-1 overflow-y-auto bg-bg p-3 text-[0.72rem] leading-relaxed" aria-live="polite" data-testid="agent-log">
        {messages.length === 0 && (
          <div className="text-mute">
            <div className="text-ph">NAVREOS QUANT AGENT · {limited ? 'limited analysis mode' : 'model online'}</div>
            <div>type a question, or pick one below. Narratives are addressed by name.</div>
            <div className="mt-2 cursor">ready</div>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={clsx('mb-3', m.role === 'user' ? 'text-ink' : 'text-dim')}>
            {m.role === 'user' ? (
              <div>
                <span className="text-ph">&gt; </span>
                {m.text}
              </div>
            ) : (
              <div>
                <div className="mb-1 flex flex-wrap items-center gap-2 text-[0.6rem] text-mute">
                  <span className="text-ph2">agent</span>
                  {m.engine && <Tag tone={m.engine === 'limited' ? 'amber' : 'ph'}>{m.engine === 'limited' ? 'LIMITED' : m.engine.toUpperCase()}</Tag>}
                  {m.dataAsOf && <span>data as of {formatStamp(m.dataAsOf)}</span>}
                  {m.sample && <Tag tone="amber">SAMPLE DATA</Tag>}
                  {m.usd !== undefined && <span className="num">${m.usd.toFixed(4)}</span>}
                </div>
                <pre className="whitespace-pre-wrap font-[inherit] text-ink">{m.fresh ? <Typed text={m.text} speed={4} /> : m.text}</pre>
              </div>
            )}
          </div>
        ))}
        {busy && <div className="label cursor">analysing</div>}
        {error && (
          <div className="text-red" role="alert">
            {error}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {QUICK.map((q) => (
          <button key={q} type="button" onClick={() => ask(q)} className="tag hover:text-ph" disabled={busy}>
            {q}
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          ask(text)
        }}
      >
        <span className="self-center text-ph">&gt;</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="why is DeFi gaining momentum?" className="flex-1" aria-label="Question" maxLength={1200} data-testid="agent-input" autoComplete="off" />
        <button type="submit" className="btn btn-solid" disabled={busy || !text.trim()} data-testid="agent-send">
          send
        </button>
      </form>
      <div className="mt-2 text-[0.6rem] text-mute">Analytical indicators, not predictions or advice. Every answer carries the timestamp of the data it read.</div>
    </div>
  )
}
