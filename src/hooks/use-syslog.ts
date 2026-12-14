'use client'

import { useSyncExternalStore } from 'react'

import { EMPTY_LOG, syslogStore } from '@/lib/syslog'

export function useSyslog() {
  return useSyncExternalStore(syslogStore.subscribe, syslogStore.get, () => EMPTY_LOG)
}
