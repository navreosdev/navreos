'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { COMMANDS, filterCommands, resolveCommand } from '@/lib/nav'
import { createStore } from '@/lib/store'

/** Open state shared with the top bar button. */
export const paletteStore = createStore(false)
export const openPalette = () => paletteStore.set(true)

const isTyping = (el: Element | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable)

export function CommandPalette() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('/')
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => paletteStore.subscribe(() => setOpen(paletteStore.get())), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !isTyping(document.activeElement) && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        e.preventDefault()
        paletteStore.set(true)
      }
      if (e.key === 'Escape') paletteStore.set(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  // the text resets every time the palette opens (state adjusted during render, not in an effect)
  const [openedFor, setOpenedFor] = useState(false)
  if (open !== openedFor) {
    setOpenedFor(open)
    if (open) {
      setText('/')
      setIndex(0)
    }
  }
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => input.current?.focus(), 10)
      return () => clearTimeout(t)
    }
  }, [open])

  const list = filterCommands(text)
  const run = useCallback(
    (href: string) => {
      paletteStore.set(false)
      router.push(href)
    },
    [router],
  )

  if (!open) return null
  const selected = list[Math.min(index, Math.max(0, list.length - 1))]
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-bg/80 p-4 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && paletteStore.set(false)} role="presentation">
      <div role="dialog" aria-label="Command palette" className="frame window-in w-full max-w-xl bg-surface">
        <div className="frame-head">
          <b>CMD</b>
          <span>command palette</span>
          <span className="ml-auto normal-case tracking-normal">
            <kbd>↑↓</kbd> <kbd>Enter</kbd> <kbd>Esc</kbd>
          </span>
        </div>
        <form
          className="p-3"
          onSubmit={(e) => {
            e.preventDefault()
            const r = resolveCommand(text) ?? (selected ? { command: selected, href: selected.to(text.replace(/^\S+\s*/, '')) } : null)
            if (r) run(r.href)
          }}
        >
          <input
            ref={input}
            value={text}
            onChange={(e) => {
              setText(`/${e.target.value.replace(/^\/+/, '')}`)
              setIndex(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIndex((i) => Math.min(list.length - 1, i + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIndex((i) => Math.max(0, i - 1))
              } else if (e.key === 'Tab' && selected) {
                e.preventDefault()
                setText(`${selected.name} `)
              }
            }}
            spellCheck={false}
            autoComplete="off"
            aria-label="Command"
            className="w-full bg-bg text-ph"
            data-testid="cmd-input"
          />
          <ul className="mt-2 max-h-[50vh] overflow-auto" role="listbox">
            {list.map((c, i) => (
              <li key={c.name} role="option" aria-selected={c === selected}>
                <button type="button" onMouseEnter={() => setIndex(i)} onClick={() => run(c.to(text.replace(/^\S+\s*/, '')))} className={`flex w-full items-baseline gap-3 px-2 py-1.5 text-left text-sm ${c === selected ? 'bg-ph/10 text-ph' : 'text-ink hover:bg-ph/5'}`}>
                  <span className="w-28 shrink-0 font-semibold">
                    {c.name} <span className="font-normal text-mute">{c.argHint ?? ''}</span>
                  </span>
                  <span className="truncate text-xs text-dim">{c.description}</span>
                </button>
              </li>
            ))}
            {list.length === 0 && <li className="px-2 py-2 text-xs text-mute">No command. Try one of: {COMMANDS.map((c) => c.name).join(' ')}</li>}
          </ul>
        </form>
      </div>
    </div>
  )
}
