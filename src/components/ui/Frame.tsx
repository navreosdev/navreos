import clsx from 'clsx'
import type { ReactNode } from 'react'

interface FrameProps {
  title?: ReactNode
  code?: string
  right?: ReactNode
  className?: string
  bodyClassName?: string
  children: ReactNode
  id?: string
  as?: 'section' | 'div' | 'article'
}

/** A terminal window: thin frame, corner ticks, a title bar with a panel code on the left and status on the right. */
export function Frame({ title, code, right, className, bodyClassName, children, id, as: Tag = 'div' }: FrameProps) {
  return (
    <Tag id={id} className={clsx('frame flex min-w-0 flex-col', className)}>
      {(title || code || right) && (
        <div className="frame-head">
          {code && <b>{code}</b>}
          {title && <span className="truncate">{title}</span>}
          {right && <span className="ml-auto flex shrink-0 items-center gap-2 normal-case tracking-normal">{right}</span>}
        </div>
      )}
      <div className={clsx('min-w-0 flex-1', bodyClassName ?? 'p-3')}>{children}</div>
    </Tag>
  )
}
