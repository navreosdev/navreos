'use client'

import clsx from 'clsx'
import { RotateCcw } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { WalletButton } from '@/components/layout/WalletButton'
import { PageHead } from '@/components/os/PageHead'
import { Meter } from '@/components/ui/Meter'
import { Loading } from '@/components/ui/States'
import { Tag } from '@/components/ui/Tag'
import { ADAPTERS, LIVE_AVAILABLE, type ExecutionMode } from '@/lib/execution/adapter'
import { formatStamp, formatUsd, shortAddress } from '@/lib/format'
import { COMPONENT_KEYS, COMPONENT_LABELS, DEFAULT_WEIGHTS } from '@/lib/narrative-engine/types'
import { isDefaultWeights, normalizeWeights } from '@/lib/narrative-engine/weights'
import { useExecution } from '@/stores/execution'
import { useHydrated } from '@/stores/hydration'
import { useIndexPaper } from '@/stores/index-paper'
import { usePaper } from '@/stores/paper'
import { xHandle } from '@/config/token'
import { useSettings } from '@/stores/settings'

interface Health {
  data: { universe: number; mappingGeneratedAt: string; coingecko: { label: string; keyed: boolean }; sources: { id: string; label: string; state: string; at: number | null; note: string | null }[] | null; sample: boolean | null; dataAsOf: number | null }
  solana: { rpc: string; network: string }
  execution: { mode: string; liveAvailable: boolean; venue: string }
  ai: { engine: string; label: string; model: string | null; dailyCapUsd: number }
  signals: { backend: string; label: string }
  token: { symbol: string | null; address: string | null; state: 'none' | 'soon' | 'live'; network: string; updatedAt: string | null }
  links?: { x: string | null; telegram: string | null; discord: string | null; github: string | null }
}

/** Settings: the score weights, display, refresh cadence, the execution mode, the paper account, the wallet, and what this deployment runs on. */
export function SettingsWorkspace() {
  const hydrated = useHydrated()
  const weights = useSettings((s) => s.weights)
  const setWeight = useSettings((s) => s.setWeight)
  const resetWeights = useSettings((s) => s.resetWeights)
  const crt = useSettings((s) => s.crt)
  const setCrt = useSettings((s) => s.setCrt)
  const refreshSec = useSettings((s) => s.refreshSec)
  const setRefreshSec = useSettings((s) => s.setRefreshSec)
  const paper = usePaper((s) => s.account)
  const resetPaper = usePaper((s) => s.reset)
  const indexPaper = useIndexPaper((s) => s.account)
  const resetIndexPaper = useIndexPaper((s) => s.reset)
  const mode = useExecution((s) => s.mode)
  const setMode = useExecution((s) => s.setMode)
  const slippagePct = useExecution((s) => s.slippagePct)
  const setSlippagePct = useExecution((s) => s.setSlippagePct)
  const [health, setHealth] = useState<Health | null>(null)
  useEffect(() => {
    fetch('/api/health', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((h: Health | null) => h && setHealth(h))
      .catch(() => {})
  }, [])
  const normalized = normalizeWeights(weights)
  const total = COMPONENT_KEYS.reduce((s, k) => s + weights[k], 0)
  const active = ADAPTERS[LIVE_AVAILABLE ? mode : 'paper']
  const clearLocal = () => {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith('navreos:')) localStorage.removeItem(k)
      sessionStorage.removeItem('navreos:booted')
    } catch {
      // storage refused
    }
    location.reload()
  }
  return (
    <div className="p-3 sm:p-4" data-testid="settings">
      <PageHead code="08" title="SETTINGS" sub="Weights change every score in the system through the ?w= parameter; nothing here is uploaded." />
      {!hydrated && <Loading label="READING SETTINGS" />}
      {hydrated && (
        <div className="grid gap-3 lg:grid-cols-2">
          <section id="weights" className="frame window-in scroll-mt-14">
            <div className="frame-head">
              <b>WGT</b>
              <span>score weights · sum {total}</span>
              <button type="button" onClick={resetWeights} disabled={isDefaultWeights(weights)} className="btn btn-sm ml-auto normal-case tracking-normal" data-testid="weights-reset">
                <RotateCcw size={11} /> defaults
              </button>
            </div>
            <div className="space-y-3 p-3">
              {COMPONENT_KEYS.map((k) => (
                <label key={k} className="block text-[0.7rem]">
                  <span className="flex items-center justify-between">
                    <span className="text-dim">{COMPONENT_LABELS[k]}</span>
                    <span className="num text-ink">
                      {weights[k]} <span className="text-mute">→ {normalized[k].toFixed(1)}%</span>
                    </span>
                  </span>
                  <input type="range" min={0} max={100} value={weights[k]} onChange={(e) => setWeight(k, Number(e.target.value))} className="mt-1 w-full" aria-label={`${COMPONENT_LABELS[k]} weight`} data-testid={`weight-${k}`} />
                  <Meter value={normalized[k]} tone="ph" className="mt-1" />
                </label>
              ))}
              <p className="text-[0.62rem] text-mute">
                Defaults {COMPONENT_KEYS.map((k) => DEFAULT_WEIGHTS[k]).join(' / ')}. Weights are renormalised to 100 and, when a component has no data, redistributed over the others. The formulas are in the{' '}
                <Link href="/docs#model" className="text-ph hover:underline">
                  docs
                </Link>
                .
              </p>
            </div>
          </section>
          <div className="space-y-3">
            <section className="frame window-in">
              <div className="frame-head">
                <b>DSP</b>
                <span>display and data</span>
              </div>
              <div className="space-y-3 p-3 text-[0.7rem]">
                <label className="flex items-center justify-between gap-3">
                  <span className="text-dim">CRT overlay (scanlines and vignette)</span>
                  <input type="checkbox" checked={crt} onChange={(e) => setCrt(e.target.checked)} className="accent-ph" data-testid="crt-toggle" />
                </label>
                <label className="flex items-center justify-between gap-3">
                  <span className="text-dim">snapshot refresh</span>
                  <select value={refreshSec} onChange={(e) => setRefreshSec(Number(e.target.value))} data-testid="refresh-select">
                    {[15, 30, 60, 120, 300].map((s) => (
                      <option key={s} value={s}>
                        every {s}s
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-[0.62rem] text-mute">Motion follows the operating system&apos;s reduced-motion preference. The boot sequence runs once per browser session.</p>
              </div>
            </section>
            <section className="frame window-in" data-testid="settings-execution">
              <div className="frame-head">
                <b>EXE</b>
                <span>execution and wallet</span>
                <span className="ml-auto normal-case tracking-normal">
                  <Tag tone={active.live ? 'red' : 'amber'}>{active.label}</Tag>
                </span>
              </div>
              <div className="space-y-3 p-3 text-[0.7rem]">
                {LIVE_AVAILABLE ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-dim">mode</span>
                    {(['paper', 'live'] as ExecutionMode[]).map((m) => (
                      <button key={m} type="button" onClick={() => setMode(m)} className={clsx('btn btn-sm', mode === m && (m === 'live' ? 'btn-red' : 'btn-solid'))} aria-pressed={mode === m} data-testid={`settings-mode-${m}`}>
                        {ADAPTERS[m].label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[0.62rem] text-mute">This deployment runs paper trading only; the live Pacifica adapter is offered when it is built with NEXT_PUBLIC_NAVREOS_EXECUTION=pacifica.</p>
                )}
                <p className="text-dim">{active.note}</p>
                {LIVE_AVAILABLE && (
                  <label className="flex items-center justify-between gap-3">
                    <span className="text-dim">live market-order slippage limit</span>
                    <select value={slippagePct} onChange={(e) => setSlippagePct(Number(e.target.value))} data-testid="settings-slippage">
                      {[0.1, 0.25, 0.5, 1, 2].map((p) => (
                        <option key={p} value={p}>
                          {p.toFixed(2)}%
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <WalletButton />
                  <span className="text-[0.62rem] text-mute">Wallet Standard · Solana mainnet · signs only on your approval</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <span className="num text-dim">
                    paper balance {formatUsd(paper.balance, 2)} · {paper.positions.length} positions · {paper.fills.length} fills
                  </span>
                  <button type="button" onClick={resetPaper} className="btn btn-sm btn-red ml-auto" data-testid="settings-paper-reset">
                    reset paper account
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <span className="num text-dim">
                    index paper balance {formatUsd(indexPaper.balance, 2)} · {indexPaper.positions.length} positions · {indexPaper.fills.length} fills
                  </span>
                  <button type="button" onClick={resetIndexPaper} className="btn btn-sm btn-red ml-auto" data-testid="settings-index-paper-reset">
                    reset index paper account
                  </button>
                </div>
              </div>
            </section>
            <section className="frame window-in">
              <div className="frame-head">
                <b>SYS</b>
                <span>this deployment</span>
              </div>
              <div className="p-3 text-[0.68rem]">
                {!health && <div className="label cursor">reading health</div>}
                {health && (
                  <dl className="grid grid-cols-[8rem_1fr] gap-y-1" data-testid="health-list">
                    <dt className="text-mute">universe</dt>
                    <dd className="text-ink">
                      {health.data.universe} assets · mapping {formatStamp(health.data.mappingGeneratedAt)}
                    </dd>
                    <dt className="text-mute">market data</dt>
                    <dd className="text-ink">
                      {health.data.coingecko.label}
                      {health.data.coingecko.keyed ? '' : ' (public, unkeyed)'}
                    </dd>
                    {(health.data.sources ?? []).map((s) => (
                      <SourceRow key={s.id} s={s} />
                    ))}
                    <dt className="text-mute">solana rpc</dt>
                    <dd className="text-ink">
                      {health.solana.rpc} · {health.solana.network}
                    </dd>
                    <dt className="text-mute">execution</dt>
                    <dd className="text-ink">{health.execution.venue}</dd>
                    <dt className="text-mute">agent</dt>
                    <dd className="text-ink">
                      {health.ai.label}
                      {health.ai.model ? ` · cap $${health.ai.dailyCapUsd}/day` : ''}
                    </dd>
                    <dt className="text-mute">signal store</dt>
                    <dd className="text-ink">{health.signals.label}</dd>
                    <dt className="text-mute">token</dt>
                    <dd className="text-ink" data-testid="health-token">
                      {health.token.state === 'none' ? 'no token announced' : `$${health.token.symbol} · ${health.token.address ? shortAddress(health.token.address, 6, 6) : 'CA: Soon'} · ${health.token.network}`}
                    </dd>
                    <dt className="text-mute">links</dt>
                    <dd className="text-ink" data-testid="health-links">
                      {health.links?.x ? (
                        <a href={health.links.x} target="_blank" rel="noreferrer" className="text-ph hover:underline">
                          X {xHandle(health.links.x) ?? health.links.x}
                        </a>
                      ) : (
                        'none published'
                      )}
                    </dd>
                  </dl>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <button type="button" onClick={clearLocal} className="btn btn-sm" data-testid="clear-local">
                    clear local data and reload
                  </button>
                  <span className="text-[0.62rem] text-mute">removes settings, watchlist, saved indices, the execution mode and the paper account from this browser</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  )
}

function SourceRow({ s }: { s: { id: string; label: string; state: string; at: number | null; note: string | null } }) {
  return (
    <>
      <dt className="text-mute">{s.id}</dt>
      <dd className="text-ink" title={s.note ?? undefined}>
        <span className={s.state === 'live' ? 'text-ph' : s.state === 'off' ? 'text-red' : 'text-amber'}>{s.state.toUpperCase()}</span> · {s.label}
        {s.at ? ` · ${formatStamp(s.at)}` : ''}
      </dd>
    </>
  )
}
