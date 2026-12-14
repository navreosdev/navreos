import type { Metadata } from 'next'

import { IndexMarketsExplorer } from '@/components/index-markets/IndexMarketsExplorer'

export const metadata: Metadata = { title: 'Index Markets', description: 'Basket perpetual index markets on narratives: one narrative, multiple assets, one position.' }

export default function Page() {
  return <IndexMarketsExplorer />
}
