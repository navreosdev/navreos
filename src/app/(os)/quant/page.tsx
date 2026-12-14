import type { Metadata } from 'next'

import { QuantWorkspace } from '@/components/quant/QuantWorkspace'

export const metadata: Metadata = { title: 'Quant Engine' }

export default function Page() {
  return <QuantWorkspace />
}
