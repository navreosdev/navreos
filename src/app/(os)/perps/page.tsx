import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PerpTerminal } from '@/components/markets/PerpTerminal'
import { Loading } from '@/components/ui/States'

export const metadata: Metadata = { title: 'Perp Terminal' }

/** Single-asset perpetuals on Pacifica. Basket perpetuals live under /markets. */
export default function Page() {
  return (
    <Suspense fallback={<Loading label="CONNECTING TO VENUE" />}>
      <PerpTerminal />
    </Suspense>
  )
}
