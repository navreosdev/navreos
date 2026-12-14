'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { SITE } from '@/config/site'
import { seeded } from '@/lib/seed'

import { Typed } from '../ui/Typed'

/**
 * The system start-up: a black screen, typed initialisation lines, a scanning radar, discovered points that
 * assemble into charts and clusters, then the identity. Plays once per browser session (sessionStorage),
 * never for reduced-motion visitors, and can be skipped at any moment with Esc or the button.
 */
const LINES = ['NAVREOS QUANT SYSTEM', 'INITIALIZING CORE MODULES...', 'CONNECTING TO SOLANA...', 'LOADING NARRATIVE ENGINE...', 'CALIBRATING MARKET INTELLIGENCE...']
const FLAG = 'navreos:booted'
type Scene = 'type' | 'radar' | 'build' | 'reveal' | 'off'

export const markBooted = () => {
  try {
    sessionStorage.setItem(FLAG, '1')
  } catch {
    // storage refused
  }
  document.documentElement.setAttribute('data-boot', 'done')
}

export function BootSequence() {
  const router = useRouter()
  const [scene, setScene] = useState<Scene | null>(null)
  const [done, setDone] = useState(0)
  const [powering, setPowering] = useState(false)
  const next = useRef<string | null>(null)

  useEffect(() => {
    let seen = false
    try {
      seen = sessionStorage.getItem(FLAG) === '1'
    } catch {
      seen = false
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (seen || reduced) {
      markBooted()
      const t = setTimeout(() => setScene('off'), 0)
      return () => clearTimeout(t)
    }
    document.documentElement.setAttribute('data-boot', 'pending')
    const t = setTimeout(() => setScene('type'), 0)
    return () => clearTimeout(t)
  }, [])

  const finish = useCallback(
    (href: string | null) => {
      next.current = href
      setPowering(true)
      setTimeout(() => {
        markBooted()
        setScene('off')
        if (href && href.startsWith('/')) router.push(href)
        else if (href) document.querySelector(href)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 650)
    },
    [router],
  )

  useEffect(() => {
    if (!scene || scene === 'off') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scene, finish])

  // scene timeline
  useEffect(() => {
    if (scene === 'radar') {
      const t = setTimeout(() => setScene('build'), 3400)
      return () => clearTimeout(t)
    }
    if (scene === 'build') {
      const t = setTimeout(() => setScene('reveal'), 3600)
      return () => clearTimeout(t)
    }
    if (scene === 'reveal') {
      const t = setTimeout(() => finish(null), 9000)
      return () => clearTimeout(t)
    }
    return undefined
  }, [scene, finish])

  if (!scene || scene === 'off') return null
  const advance = () => {
    if (scene === 'type') setScene('radar')
    else if (scene === 'radar') setScene('build')
    else if (scene === 'build') setScene('reveal')
  }

  return (
    <div className={`fixed inset-0 z-50 flex flex-col bg-bg text-ph ${powering ? 'boot-off' : ''}`} data-testid="boot" data-scene={scene} onClick={scene !== 'reveal' ? advance : undefined} role="presentation">
      <div className="pointer-events-none absolute left-4 top-4 text-[0.62rem] tracking-[0.2em] text-mute">NAVREOS BIOS · {SITE.version}</div>
      {scene === 'type' && (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-xl text-sm sm:text-base">
            {LINES.slice(0, done + 1).map((line, i) => (
              <div key={line} className="flex items-baseline gap-3 py-0.5">
                <span className="text-mute">&gt;</span>
                <Typed text={line} speed={i === 0 ? 40 : 18} cursor={i === done} onDone={() => setTimeout(() => (i < LINES.length - 1 ? setDone(i + 1) : setScene('radar')), i === 0 ? 500 : 260)} />
                {i < done && <span className="text-ph2">OK</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      {(scene === 'radar' || scene === 'build' || scene === 'reveal') && <BootCanvas scene={scene} />}
      {scene === 'reveal' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
          <h1 className="display text-[clamp(3.2rem,12vw,8.5rem)] text-ph glow" data-testid="boot-title">
            {[...'NAVREOS'].map((ch, i) => (
              <span key={i} className="inline-block animate-[windowIn_500ms_both]" style={{ animationDelay: `${i * 90}ms` }}>
                {ch}
              </span>
            ))}
          </h1>
          <p className="mt-4 text-base tracking-[0.3em] text-ink sm:text-xl" style={{ animation: 'windowIn 600ms 900ms both' }}>
            DECODE THE NARRATIVE.
            <br />
            TRADE THE MOMENTUM.
          </p>
          <p className="mt-4 max-w-lg text-xs text-dim sm:text-sm" style={{ animation: 'windowIn 600ms 1300ms both' }}>
            {SITE.secondary}
          </p>
          <div className="pointer-events-auto mt-8 flex flex-wrap justify-center gap-3" style={{ animation: 'windowIn 600ms 1700ms both' }}>
            <button type="button" className="btn btn-solid" onClick={() => finish('/terminal')} data-testid="boot-enter">
              ENTER TERMINAL
            </button>
            <button type="button" className="btn" onClick={() => finish('#intelligence')} data-testid="boot-explore">
              EXPLORE INTELLIGENCE
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          finish(null)
        }}
        className="absolute bottom-4 right-4 z-10 border border-line2 px-3 py-1.5 text-[0.65rem] tracking-[0.2em] text-dim hover:border-ph hover:text-ph"
        data-testid="boot-skip"
      >
        SKIP INTRO <kbd>ESC</kbd>
      </button>
      <div className="pointer-events-none absolute bottom-4 left-4 text-[0.62rem] tracking-[0.2em] text-mute">{scene === 'type' ? 'SYSTEM INITIALIZATION' : scene === 'radar' ? 'RADAR ACTIVATION' : scene === 'build' ? 'DATA CONSTRUCTION' : 'SYSTEM REVEAL'}</div>
      <style>{`.boot-off{animation:bootOff 650ms cubic-bezier(.7,0,.3,1) forwards;transform-origin:center}@keyframes bootOff{0%{transform:scale(1,1);opacity:1}55%{transform:scale(1.02,.006);opacity:1;filter:brightness(2)}100%{transform:scale(0,.004);opacity:0}}`}</style>
    </div>
  )
}

/* ------------------------------------------------------------------ canvas scenes */
interface Pt {
  a: number
  r: number
  x: number
  y: number
  tx: number
  ty: number
  born: number
  size: number
  label: string
}

const LABELS = ['AI AGENTS', 'DEPIN', 'MEMES', 'RWA', 'SOLANA', 'DEFI', 'PRIVACY', 'GAMING', 'L1', 'COMPUTE', 'AI INFRA', 'TOKENIZED']

function BootCanvas({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef(scene)
  useEffect(() => {
    sceneRef.current = scene
  }, [scene])
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const rand = seeded(7)
    const pts: Pt[] = Array.from({ length: 30 }, (_, i) => {
      const a = rand() * Math.PI * 2
      const r = 0.25 + rand() * 0.7
      return { a, r, x: 0, y: 0, tx: 0, ty: 0, born: -1, size: 1.5 + rand() * 2.5, label: LABELS[i % LABELS.length] as string }
    })
    let raf = 0
    const t0 = performance.now()
    let sceneStart = t0
    let lastScene: Scene = sceneRef.current
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.floor(canvas.clientWidth * dpr)
      canvas.height = Math.floor(canvas.clientHeight * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
    const draw = (now: number) => {
      const s = sceneRef.current
      if (s !== lastScene) {
        lastScene = s
        sceneStart = now
      }
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      const cx = w / 2
      const cy = h / 2
      const R = Math.min(w, h) * 0.36
      const elapsed = now - t0
      const local = now - sceneStart
      ctx.clearRect(0, 0, w, h)
      // radar geometry always underneath, fading in the build scene
      const radarAlpha = s === 'radar' ? Math.min(1, local / 600) : s === 'build' ? Math.max(0.15, 1 - local / 1200) : 0.12
      ctx.save()
      ctx.globalAlpha = radarAlpha
      ctx.strokeStyle = '#1c3a26'
      ctx.lineWidth = 1
      for (const k of [0.25, 0.5, 0.75, 1]) {
        ctx.beginPath()
        ctx.arc(cx, cy, R * k, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.moveTo(cx - R, cy)
      ctx.lineTo(cx + R, cy)
      ctx.moveTo(cx, cy - R)
      ctx.lineTo(cx, cy + R)
      ctx.stroke()
      ctx.restore()
      const sweep = (elapsed / 1400) * Math.PI * 2
      if (s === 'radar' || (s === 'build' && local < 900)) {
        const grad = ctx.createConicGradient(sweep - Math.PI / 2, cx, cy)
        grad.addColorStop(0, 'rgba(57,255,120,0)')
        grad.addColorStop(0.8, 'rgba(57,255,120,0)')
        grad.addColorStop(1, 'rgba(57,255,120,0.35)')
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(cx, cy, R, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#39ff78'
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx + Math.cos(sweep - Math.PI / 2) * R, cy + Math.sin(sweep - Math.PI / 2) * R)
        ctx.stroke()
      }
      // points: born when the sweep passes them (radar); morph to layouts (build); settle (reveal)
      const phase = ((sweep % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      pts.forEach((p, i) => {
        const radarX = cx + Math.cos(p.a - Math.PI / 2) * R * p.r
        const radarY = cy + Math.sin(p.a - Math.PI / 2) * R * p.r
        if (s === 'radar') {
          if (p.born < 0 && (phase >= p.a || elapsed > 3000)) p.born = now
          p.x = radarX
          p.y = radarY
        } else if (s === 'build') {
          if (p.born < 0) p.born = now
          const step = local < 1800 ? 0 : 1
          const k = ease(Math.min(1, ((local % 1800) + (step === 1 ? 0 : 0)) / 1100))
          if (step === 0) {
            // line chart + bars across the width
            const col = i / (pts.length - 1)
            p.tx = w * 0.12 + col * w * 0.76
            p.ty = i < 18 ? cy - 30 - Math.sin(i * 0.9) * 40 - i * 3 : cy + 60 + (i % 5) * 18
          } else {
            // four clusters
            const c = i % 4
            const cxs = [w * 0.28, w * 0.72, w * 0.28, w * 0.72]
            const cys = [cy - R * 0.45, cy - R * 0.45, cy + R * 0.45, cy + R * 0.45]
            const ang = (i / 4) * 0.9
            p.tx = (cxs[c] as number) + Math.cos(ang * 7) * 42
            p.ty = (cys[c] as number) + Math.sin(ang * 7) * 26
          }
          const fromX = step === 0 ? radarX : p.x
          const fromY = step === 0 ? radarY : p.y
          p.x = fromX + (p.tx - fromX) * (step === 0 ? k : Math.min(1, 0.08 + k * 0.92))
          p.y = fromY + (p.ty - fromY) * (step === 0 ? k : Math.min(1, 0.08 + k * 0.92))
        } else if (s === 'reveal') {
          p.x += (radarX - p.x) * 0.04
          p.y += (radarY - p.y) * 0.04
        }
      })
      // connections
      ctx.lineWidth = 1
      for (let i = 0; i < pts.length; i += 1) {
        const a = pts[i] as Pt
        if (a.born < 0) continue
        for (let j = i + 1; j < pts.length; j += 1) {
          const b = pts[j] as Pt
          if (b.born < 0) continue
          const d = Math.hypot(a.x - b.x, a.y - b.y)
          const limit = s === 'build' ? 70 : R * 0.42
          if (d > limit) continue
          const age = Math.min(1, (now - Math.max(a.born, b.born)) / 900)
          ctx.strokeStyle = `rgba(22,201,90,${(0.35 * (1 - d / limit) * age).toFixed(3)})`
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
      }
      // build-scene line chart
      if (s === 'build' && local < 1800) {
        const k = ease(Math.min(1, local / 1100))
        const chart = pts.slice(0, 18)
        ctx.strokeStyle = 'rgba(57,255,120,0.9)'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        chart.forEach((p, i) => {
          if (i / chart.length > k) return
          if (i === 0) ctx.moveTo(p.x, p.y)
          else ctx.lineTo(p.x, p.y)
        })
        ctx.stroke()
        pts.slice(18).forEach((p) => {
          ctx.fillStyle = 'rgba(57,255,120,0.5)'
          ctx.fillRect(p.x - 6, p.y, 12, Math.max(2, (cy + 150 - p.y) * k))
        })
      }
      // blips
      pts.forEach((p, i) => {
        if (p.born < 0) return
        const age = Math.min(1, (now - p.born) / 500)
        const glow = s === 'radar' ? Math.max(0, 1 - ((phase - p.a + Math.PI * 2) % (Math.PI * 2)) / 1.2) : 0
        ctx.fillStyle = `rgba(57,255,120,${(0.55 + 0.45 * glow) * age})`
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (1 + glow * 0.8), 0, Math.PI * 2)
        ctx.fill()
        if ((s === 'build' && local >= 1800 && i % 4 === 0 && i < 12) || (s === 'radar' && glow > 0.6 && i < 12)) {
          ctx.fillStyle = `rgba(212,235,221,${(0.9 * age).toFixed(2)})`
          ctx.font = '10px var(--font-plex), monospace'
          ctx.fillText(p.label, p.x + 8, p.y - 6)
        }
      })
      // scene captions
      ctx.fillStyle = 'rgba(120,168,137,0.9)'
      ctx.font = '11px var(--font-plex), monospace'
      const caption = s === 'radar' ? `SCANNING ${Math.min(pts.length, pts.filter((p) => p.born >= 0).length)} SIGNALS · ${Math.floor((elapsed / 1400) % 100)} SWEEPS` : s === 'build' ? (local < 1800 ? 'CONSTRUCTING MARKET GRAPHS · MOMENTUM · VOLUME' : 'CLUSTERING ASSETS · NARRATIVE STRUCTURE · INDEX BASKETS') : 'SYSTEM READY'
      ctx.fillText(caption, cx - ctx.measureText(caption).width / 2, cy + R + 28)
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])
  return <canvas ref={ref} className={`absolute inset-0 h-full w-full transition-[transform,opacity] duration-1000 ${scene === 'reveal' ? 'scale-[0.6] opacity-30' : ''}`} aria-hidden />
}
