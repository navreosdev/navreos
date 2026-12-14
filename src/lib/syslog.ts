import { createStore } from './store'

/** The system log shown in the Overview: data loads, venue stream state, wallet and paper events. Memory only. */
export type LogKind = 'data' | 'venue' | 'wallet' | 'paper' | 'sys'

export interface LogLine {
  id: number
  at: number
  kind: LogKind
  text: string
}

let seq = 0
export const syslogStore = createStore<LogLine[]>([])
export const EMPTY_LOG: LogLine[] = []

export function syslog(kind: LogKind, text: string): void {
  seq += 1
  const line: LogLine = { id: seq, at: Date.now(), kind, text }
  syslogStore.set((lines) => {
    const last = lines[0]
    if (last && last.kind === kind && last.text === text && Date.now() - last.at < 5_000) return lines
    return [line, ...lines].slice(0, 200)
  })
}
