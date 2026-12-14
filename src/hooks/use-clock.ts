'use client'

import { useEffect, useSyncExternalStore } from 'react'

import { createStore } from '@/lib/store'

const store = createStore<number>(0)
let mounted = 0
let timer: ReturnType<typeof setInterval> | null = null

/** The current time, ticking once a second, 0 on the server so the markup matches before hydration. */
export function useNow(): number {
  const now = useSyncExternalStore(store.subscribe, store.get, () => 0)
  useEffect(() => {
    mounted += 1
    if (mounted === 1) {
      store.set(Date.now())
      timer = setInterval(() => store.set(Date.now()), 1000)
    }
    return () => {
      mounted -= 1
      if (mounted === 0 && timer) {
        clearInterval(timer)
        timer = null
      }
    }
  }, [])
  return now
}
