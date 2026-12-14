'use client'

import { Maximize2, Minimize2 } from 'lucide-react'
import type { ReactNode } from 'react'

import { Frame } from '@/components/ui/Frame'

/** An Overview panel: a numbered window that can take the whole workspace. */
export function Panel({ code, title, right, children, maximised, onToggle, className, bodyClassName }: { code: string; title: string; right?: ReactNode; children: ReactNode; maximised: boolean; onToggle: () => void; className?: string; bodyClassName?: string }) {
  return (
    <Frame
      code={code}
      title={title}
      className={className}
      bodyClassName={bodyClassName}
      id={`panel-${code}`}
      right={
        <>
          {right}
          <button type="button" onClick={onToggle} className="text-mute hover:text-ph" aria-label={maximised ? `Restore panel ${code}` : `Maximise panel ${code}`} data-testid={`panel-max-${code}`}>
            {maximised ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
        </>
      }
    >
      {children}
    </Frame>
  )
}
