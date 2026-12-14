import type { Metadata } from 'next'

import { NarrativeDetail } from '@/components/radar/NarrativeDetail'
import { definitionOf } from '@/lib/market-data/snapshot'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const def = definitionOf(id)
  return { title: def ? `${def.name} · Narrative Radar` : 'Narrative Radar' }
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <NarrativeDetail id={id} />
}
