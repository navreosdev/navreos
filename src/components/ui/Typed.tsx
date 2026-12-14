'use client'

import { useEffect, useState } from 'react'

/** Types `text` one character at a time once mounted (reduced motion: at once). Calls onDone when finished. */
export function Typed({ text, speed = 16, delay = 0, onDone, className, cursor = false }: { text: string; speed?: number; delay?: number; onDone?: () => void; className?: string; cursor?: boolean }) {
  const [typed, setTyped] = useState(0)
  const [reduced, setReduced] = useState(false)
  const n = reduced ? text.length : typed
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // reduced motion: show the whole text at once; the state flip happens in a timer callback, not in the effect body
      const t = setTimeout(() => {
        setReduced(true)
        onDone?.()
      }, 0)
      return () => clearTimeout(t)
    }
    let i = 0
    let timer: ReturnType<typeof setTimeout>
    const start = setTimeout(() => {
      const step = () => {
        i += 1
        setTyped(i)
        if (i < text.length) timer = setTimeout(step, speed)
        else onDone?.()
      }
      timer = setTimeout(step, speed)
    }, delay)
    return () => {
      clearTimeout(start)
      clearTimeout(timer)
    }
    // onDone is intentionally not a dependency: the parent passes a fresh closure every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, speed, delay])
  return (
    <span className={`${className ?? ''} ${cursor && n < text.length ? 'cursor' : ''}`.trim()}>
      {text.slice(0, n)}
      {n < text.length && <span className="invisible">{text.slice(n)}</span>}
    </span>
  )
}
