'use client'

import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

/** A centred terminal dialog on a dark veil. Escape and the veil close it. */
export function Modal({ open, onClose, title, code, children, wide = false }: { open: boolean; onClose: () => void; title: string; code?: string; children: ReactNode; wide?: boolean }) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    first.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()} role="presentation">
      <div role="dialog" aria-modal="true" aria-label={title} className={`frame window-in w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90dvh] overflow-auto bg-surface`}>
        <div className="frame-head">
          {code && <b>{code}</b>}
          <span>{title}</span>
          <button ref={first} type="button" onClick={onClose} className="ml-auto text-mute hover:text-ph" aria-label="Close">
            <X size={14} />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  )
}
