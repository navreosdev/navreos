'use client'

import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'

/** Copies a published address to the clipboard and says so for a moment. */
export function CopyAddress({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(t)
  }, [copied])
  return (
    <button
      type="button"
      className="tag hover:text-ph"
      onClick={() => {
        navigator.clipboard
          ?.writeText(value)
          .then(() => setCopied(true))
          .catch(() => setCopied(false))
      }}
      aria-label="Copy the contract address"
      data-testid="token-copy"
    >
      {copied ? <Check size={10} /> : <Copy size={10} />} {copied ? 'copied' : 'copy'}
    </button>
  )
}
