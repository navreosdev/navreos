import 'server-only'

/**
 * A per-address token bucket for the public JSON routes. Memory of this instance only: on a serverless host
 * every instance keeps its own buckets, which is the right grain for protecting that instance's upstreams.
 */
interface Bucket {
  tokens: number
  at: number
}

const buckets = new Map<string, Bucket>()
let sweptAt = 0

export interface RateLimitResult {
  ok: boolean
  remaining: number
  /** Seconds until a token is available when refused. */
  retryAfter: number
}

export function rateLimit(key: string, perMinute: number, now = Date.now()): RateLimitResult {
  if (now - sweptAt > 60_000) {
    for (const [k, b] of buckets) if (now - b.at > 120_000) buckets.delete(k)
    sweptAt = now
  }
  const rate = perMinute / 60_000
  const b = buckets.get(key) ?? { tokens: perMinute, at: now }
  b.tokens = Math.min(perMinute, b.tokens + (now - b.at) * rate)
  b.at = now
  if (b.tokens < 1) {
    buckets.set(key, b)
    return { ok: false, remaining: 0, retryAfter: Math.ceil((1 - b.tokens) / rate / 1000) }
  }
  b.tokens -= 1
  buckets.set(key, b)
  return { ok: true, remaining: Math.floor(b.tokens), retryAfter: 0 }
}

export function clientKey(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for')
  return (fwd ? fwd.split(',')[0]?.trim() : null) || request.headers.get('x-real-ip') || 'local'
}
