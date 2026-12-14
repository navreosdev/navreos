import type { Metadata } from 'next'

import { ForgeWorkspace } from '@/components/forge/ForgeWorkspace'

export const metadata: Metadata = { title: 'Index Forge' }

export default function Page() {
  return <ForgeWorkspace />
}
