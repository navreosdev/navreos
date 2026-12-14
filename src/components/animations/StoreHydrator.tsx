'use client'

import { useEffect } from 'react'

import { rehydrateStores } from '@/stores/hydration'

export function StoreHydrator() {
  useEffect(() => {
    rehydrateStores()
  }, [])
  return null
}
