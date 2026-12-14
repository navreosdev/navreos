'use client'

import { useEffect } from 'react'

/**
 * Switches the page's motion on after hydration and reveals [data-reveal] elements as they scroll into view.
 * Before this runs (no JavaScript, reduced motion) every element is visible, so nothing is ever hidden for a
 * reader who never gets the animation. A data attribute is used rather than a class, so React's className
 * updates cannot wipe it.
 */
export function MotionController() {
  useEffect(() => {
    const root = document.documentElement
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || typeof IntersectionObserver === 'undefined') {
      root.setAttribute('data-motion', 'off')
      return
    }
    root.setAttribute('data-motion', 'on')
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const el = entry.target as HTMLElement
          const delay = Number(el.dataset.delay ?? 0)
          if (delay > 0) el.style.transitionDelay = `${delay}ms`
          el.setAttribute('data-in', '1')
          observer.unobserve(el)
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    )
    const watch = () => document.querySelectorAll<HTMLElement>('[data-reveal]:not([data-in])').forEach((el) => observer.observe(el))
    watch()
    const mutations = new MutationObserver(watch)
    mutations.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      mutations.disconnect()
    }
  }, [])
  return null
}
