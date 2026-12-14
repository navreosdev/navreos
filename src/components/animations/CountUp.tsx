'use client'

import { useEffect, useRef, useState } from 'react'

/** Counts from 0 to `value` once the element is on screen. The resting state is always the final value. */
export function CountUp({ value, digits = 0, prefix = '', suffix = '', duration = 1100, className }: { value: number; digits?: number; prefix?: string; suffix?: string; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState<number | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // reduced motion: `shown` stays null and the final value renders as is
    if (reduced || typeof IntersectionObserver === 'undefined') return
    let raf = 0
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      io.disconnect()
      const t0 = performance.now()
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / duration)
        const e = 1 - Math.pow(1 - k, 3)
        setShown(value * e)
        if (k < 1) raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    })
    io.observe(el)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [value, duration])
  const v = shown === null ? value : shown
  return (
    <span ref={ref} className={`num ${className ?? ''}`}>
      {prefix}
      {v.toFixed(digits)}
      {suffix}
    </span>
  )
}
