import type { Metadata } from 'next'

import { Overview } from '@/components/os/Overview'

export const metadata: Metadata = { title: 'Quant Terminal' }

export default function Page() {
  return <Overview />
}
