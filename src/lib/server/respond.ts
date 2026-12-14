import 'server-only'

import { NextResponse } from 'next/server'

/** JSON responses with CDN caching: short s-maxage, long stale-while-revalidate. */
export function ok<T>(data: T, { sMaxAge = 30, swr = 300 }: { sMaxAge?: number; swr?: number } = {}): NextResponse {
  return NextResponse.json(data, { headers: { 'cache-control': `public, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`, 'x-navreos-at': String(Date.now()) } })
}

export function fail(status: number, message: string, extra: Record<string, unknown> = {}): NextResponse {
  return NextResponse.json({ error: message, ...extra }, { status, headers: { 'cache-control': 'no-store' } })
}

export const noStore = <T>(data: T, status = 200): NextResponse => NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } })
