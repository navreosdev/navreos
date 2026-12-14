import type { Metadata } from 'next'

import { WatchlistWorkspace } from '@/components/os/WatchlistWorkspace'

export const metadata: Metadata = { title: 'Watchlists' }

export default function Page() {
  return <WatchlistWorkspace />
}
