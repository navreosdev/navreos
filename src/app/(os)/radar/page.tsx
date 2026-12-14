import type { Metadata } from 'next'

import { RadarWorkspace } from '@/components/radar/RadarWorkspace'

export const metadata: Metadata = { title: 'Narrative Radar' }

export default function Page() {
  return <RadarWorkspace />
}
