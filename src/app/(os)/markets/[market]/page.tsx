import type { Metadata } from 'next'

import { IndexMarketDetail } from '@/components/index-markets/IndexMarketDetail'
import { INDEX_DEFINITIONS, indexDefinition } from '@/lib/index-markets/definitions'

export async function generateMetadata({ params }: { params: Promise<{ market: string }> }): Promise<Metadata> {
  const { market } = await params
  const def = indexDefinition(market)
  return { title: def ? `${def.name} · ${def.perp.symbol}` : 'Index Markets', description: def?.description }
}

export function generateStaticParams() {
  return INDEX_DEFINITIONS.map((d) => ({ market: d.id }))
}

export default async function Page({ params }: { params: Promise<{ market: string }> }) {
  const { market } = await params
  return <IndexMarketDetail id={market} />
}
