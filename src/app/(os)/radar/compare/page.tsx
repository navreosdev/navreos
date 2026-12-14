import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CompareWorkspace } from '@/components/radar/CompareWorkspace'
import { Loading } from '@/components/ui/States'

export const metadata: Metadata = { title: 'Compare Narratives' }

export default function Page() {
  return (
    <Suspense fallback={<Loading label="LOADING" />}>
      <CompareWorkspace />
    </Suspense>
  )
}
