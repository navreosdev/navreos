import 'server-only'

/**
 * A small in-memory cache for server reads: fresh for `ttl`, served stale for `stale` more while a refresh
 * runs, and never fetched twice at once. On a serverless host each instance keeps its own copy; the public
 * APIs this app reads allow that comfortably because every route also sets CDN cache headers.
 */
interface Entry<T> {
  value: T
  at: number
  inflight: Promise<T> | null
  lastError: string | null
}

const store = new Map<string, Entry<unknown>>()

export interface CachedResult<T> {
  value: T
  /** When the value was loaded (ms). */
  at: number
  /** True when the value is older than its TTL and a refresh failed or is still running. */
  stale: boolean
  /** The last loader failure, when the value shown is stale because of it. */
  error: string | null
}

export async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>, staleMs = ttlMs * 10): Promise<CachedResult<T>> {
  const now = Date.now()
  const entry = store.get(key) as Entry<T> | undefined
  if (entry && now - entry.at < ttlMs) return { value: entry.value, at: entry.at, stale: false, error: null }
  const run = (): Promise<T> => {
    const p = loader()
      .then((value) => {
        store.set(key, { value, at: Date.now(), inflight: null, lastError: null })
        return value
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error)
        const current = store.get(key) as Entry<T> | undefined
        if (current) store.set(key, { ...current, inflight: null, lastError: message })
        throw error
      })
    store.set(key, { value: entry?.value as T, at: entry?.at ?? 0, inflight: p, lastError: entry?.lastError ?? null })
    return p
  }
  if (entry && now - entry.at < staleMs) {
    // serve stale, refresh behind it
    if (!entry.inflight) run().catch(() => {})
    return { value: entry.value, at: entry.at, stale: true, error: entry.lastError }
  }
  const inflight = entry?.inflight ?? run()
  try {
    const value = await inflight
    const fresh = store.get(key) as Entry<T>
    return { value, at: fresh.at, stale: false, error: null }
  } catch (error) {
    if (entry && entry.at > 0) return { value: entry.value, at: entry.at, stale: true, error: error instanceof Error ? error.message : String(error) }
    throw error
  }
}

export function peek<T>(key: string): { value: T; at: number } | null {
  const entry = store.get(key) as Entry<T> | undefined
  return entry && entry.at > 0 ? { value: entry.value, at: entry.at } : null
}

export function forget(key: string): void {
  store.delete(key)
}
