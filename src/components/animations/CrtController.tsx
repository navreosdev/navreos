'use client'

import { useEffect } from 'react'

import { useSettings } from '@/stores/settings'

/** Applies the CRT overlay setting (scanlines + vignette) to the body. Markup starts with it on, as the default setting. */
export function CrtController() {
  const crt = useSettings((s) => s.crt)
  useEffect(() => {
    document.body.classList.toggle('crt', crt)
  }, [crt])
  return null
}
