import type { Metadata } from 'next'
import { Suspense } from 'react'

import { AgentConsole } from '@/components/agent/AgentConsole'
import { Loading } from '@/components/ui/States'

export const metadata: Metadata = { title: 'AI Quant Agent' }

export default function Page() {
  return (
    <Suspense fallback={<Loading label="LOADING AGENT" />}>
      <AgentConsole />
    </Suspense>
  )
}
