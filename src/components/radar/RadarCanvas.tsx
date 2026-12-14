'use client'

import { useEffect, useRef, useState } from 'react'

import type { CorrelationMatrix } from '@/lib/narrative-engine/correlation'
import type { NarrativeScore } from '@/lib/narrative-engine/types'

/**
 * The narrative radar: each narrative is a blip whose distance from the centre is 100 − score (a strong
 * narrative sits near the centre), whose size follows market cap, and which lights up as the sweep passes.
 * Pairs correlated above 0.55 over the last 7 days are joined. Pointer-over selects a blip.
 */
export function RadarCanvas({ narratives, correlation, selected, onSelect, className, dense = false }: { narratives: NarrativeScore[]; correlation: CorrelationMatrix | null; selected?: string | null; onSelect?: (id: string | null) => void; className?: string; dense?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const dataRef = useRef({ narratives, correlation, selected })
  const [hover, setHover] = useState<string | null>(null)
  useEffect(() => {
    dataRef.current = { narratives, correlation, selected }
  }, [narratives, correlation, selected])
  const hoverRef = useRef<string | null>(null)
  useEffect(() => {
    hoverRef.current = hover
  }, [hover])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // canvas text cannot resolve var(): read the registered family once
    const family = `${getComputedStyle(document.documentElement).getPropertyValue('--font-plex').trim() || 'monospace'}, monospace`
    let raf = 0
    const t0 = performance.now()
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.floor(canvas.clientWidth * dpr)
      canvas.height = Math.floor(canvas.clientHeight * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const positions = new Map<string, { x: number; y: number; r: number }>()
    const draw = (now: number) => {
      const { narratives: list, correlation: corr, selected: sel } = dataRef.current
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      const cx = w / 2
      const cy = h / 2
      const R = Math.min(w, h) * 0.44
      const elapsed = reduced ? 0 : now - t0
      ctx.clearRect(0, 0, w, h)
      ctx.strokeStyle = '#1c3a26'
      ctx.lineWidth = 1
      for (const k of [0.25, 0.5, 0.75, 1]) {
        ctx.beginPath()
        ctx.arc(cx, cy, R * k, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.setLineDash([3, 5])
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI
        ctx.beginPath()
        ctx.moveTo(cx - Math.cos(a) * R, cy - Math.sin(a) * R)
        ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
        ctx.stroke()
      }
      ctx.setLineDash([])
      ctx.fillStyle = '#78a889'
      ctx.font = `${dense ? 9 : 10}px ${family}`
      for (const k of [0.25, 0.5, 0.75, 1]) ctx.fillText(String(Math.round(100 - k * 100)), cx + 4, cy - R * k + 10)
      const sweep = (elapsed / 4000) * Math.PI * 2
      if (!reduced) {
        const grad = ctx.createConicGradient(sweep - Math.PI / 2, cx, cy)
        grad.addColorStop(0, 'rgba(57,255,120,0)')
        grad.addColorStop(0.82, 'rgba(57,255,120,0)')
        grad.addColorStop(1, 'rgba(57,255,120,0.28)')
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(cx, cy, R, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'rgba(57,255,120,0.9)'
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx + Math.cos(sweep - Math.PI / 2) * R, cy + Math.sin(sweep - Math.PI / 2) * R)
        ctx.stroke()
      }
      const n = list.length
      const maxCap = Math.max(1, ...list.map((x) => x.marketCap))
      positions.clear()
      list.forEach((item, i) => {
        const a = (i / Math.max(1, n)) * Math.PI * 2 + Math.PI / n
        const dist = ((100 - item.score) / 100) * R
        const x = cx + Math.cos(a - Math.PI / 2) * dist
        const y = cy + Math.sin(a - Math.PI / 2) * dist
        const r = 3 + Math.sqrt(item.marketCap / maxCap) * (dense ? 7 : 10)
        positions.set(item.id, { x, y, r })
      })
      if (corr) {
        for (let i = 0; i < corr.ids.length; i += 1) {
          for (let j = i + 1; j < corr.ids.length; j += 1) {
            const v = corr.matrix[i]?.[j]
            if (v === null || v === undefined || v < 0.55) continue
            const a = positions.get(corr.ids[i] as string)
            const b = positions.get(corr.ids[j] as string)
            if (!a || !b) continue
            ctx.strokeStyle = `rgba(22,201,90,${(0.15 + (v - 0.55) * 0.9).toFixed(3)})`
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }
      }
      const phase = ((sweep % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      list.forEach((item, i) => {
        const p = positions.get(item.id)
        if (!p) return
        const a = (i / Math.max(1, n)) * Math.PI * 2 + Math.PI / n
        const since = ((phase - a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)
        const glow = reduced ? 0.4 : Math.max(0, 1 - since * 3)
        const active = item.id === sel || item.id === hoverRef.current
        const tone = item.classification === 'DECLINING' ? '255,85,85' : item.classification === 'WEAKENING' ? '245,185,66' : '57,255,120'
        ctx.fillStyle = `rgba(${tone},${(0.35 + glow * 0.5).toFixed(2)})`
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r * (1 + glow * 0.35), 0, Math.PI * 2)
        ctx.fill()
        if (active) {
          ctx.strokeStyle = '#d4ebdd'
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.r + 5, 0, Math.PI * 2)
          ctx.stroke()
          ctx.lineWidth = 1
        }
        ctx.fillStyle = active ? '#d4ebdd' : `rgba(212,235,221,${(0.55 + glow * 0.45).toFixed(2)})`
        ctx.font = `${active ? 'bold ' : ''}${dense ? 9 : 10}px ${family}`
        const label = `${item.name}${dense ? '' : ` ${item.score.toFixed(0)}`}`
        const tw = ctx.measureText(label).width
        // Label to the right of blips on the right half, to the left on the left half, clamped inside the canvas.
        let lx = p.x + (Math.cos(a - Math.PI / 2) >= 0 ? p.r + 6 : -p.r - 6 - tw)
        lx = Math.max(4, Math.min(w - 4 - tw, lx))
        ctx.fillText(label, lx, p.y + 4)
      })
      if (!reduced || list.length === 0) raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      let best: string | null = null
      let bestD = 18
      for (const [id, p] of positions) {
        const d = Math.hypot(p.x - x, p.y - y) - p.r
        if (d < bestD) {
          bestD = d
          best = id
        }
      }
      setHover(best)
      canvas.style.cursor = best ? 'pointer' : 'default'
      if (reduced) raf = requestAnimationFrame(draw)
    }
    const onLeave = () => setHover(null)
    const onClick = () => {
      if (hoverRef.current && onSelect) onSelect(hoverRef.current)
    }
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerleave', onLeave)
    canvas.addEventListener('click', onClick)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('click', onClick)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dense])
  const hovered = hover ? narratives.find((n) => n.id === hover) : null
  return (
    <div className={`relative ${className ?? ''}`}>
      <canvas ref={ref} className="block h-full w-full" role="img" aria-label="Narrative radar: strong narratives near the centre" />
      {hovered && (
        <div className="pointer-events-none absolute left-2 top-2 border border-line2 bg-bg/90 px-2 py-1 text-[0.68rem]">
          <span className="text-ph">{hovered.name}</span> <span className="num text-ink">{hovered.score.toFixed(1)}</span> <span className="text-mute">{hovered.classification}</span>
        </div>
      )}
    </div>
  )
}
