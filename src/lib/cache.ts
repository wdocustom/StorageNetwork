// ═══════════════════════════════════════════════════════════════════════════
// TTL Cache — Cloudflare Workers KV with In-Memory Fallback
//
// Workers KV (binding CACHE_KV, wrangler.jsonc) is the shared store, so
// cached values survive across Worker instances and locations. Falls back
// to an in-memory Map where the binding isn't available (local dev, tests).
// KV notes: entries live at least 60 s (its minimum TTL); an invalidate is
// immediate where it ran and reaches every location within about a minute.
// ═══════════════════════════════════════════════════════════════════════════

interface KvStore {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

const KV_MIN_TTL_S = 60;

/** The CACHE_KV binding, when running on Cloudflare. */
async function kvStore(): Promise<KvStore | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return ((getCloudflareContext().env as { CACHE_KV?: KvStore }).CACHE_KV) ?? null;
  } catch {
    return null;
  }
}

let warnedOnce = false;

// ── Cache Implementation ─────────────────────────────────────────────────

interface MemEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlCache<T> {
  private memStore = new Map<string, MemEntry<T>>();
  private readonly defaultTtlMs: number;
  private readonly prefix: string;
  private lastGc = Date.now();
  private readonly gcIntervalMs = 30_000;

  constructor(defaultTtlMs = 60_000, prefix = "cache") {
    this.defaultTtlMs = defaultTtlMs;
    this.prefix = prefix;
  }

  private kvKey(key: string): string {
    return `${this.prefix}:${key}`;
  }

  async get(key: string): Promise<T | undefined> {
    const kv = await kvStore();
    if (kv) {
      try {
        const val = (await kv.get(this.kvKey(key), "json")) as T | null;
        return val ?? undefined;
      } catch {
        // KV error — fall through to memory
      }
    }
    // Fallback: in-memory
    const entry = this.memStore.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.memStore.delete(key);
      return undefined;
    }
    return entry.value;
  }

  async set(key: string, value: T, ttlMs?: number): Promise<void> {
    const ttl = ttlMs ?? this.defaultTtlMs;
    const kv = await kvStore();
    if (kv) {
      try {
        await kv.put(this.kvKey(key), JSON.stringify(value), {
          expirationTtl: Math.max(KV_MIN_TTL_S, Math.ceil(ttl / 1000)),
        });
        return;
      } catch {
        // KV error — fall through to memory
      }
    }
    // Fallback: in-memory
    if (!warnedOnce) {
      console.warn("[Cache] CACHE_KV binding not available — using in-memory fallback (local dev).");
      warnedOnce = true;
    }
    this.gc();
    this.memStore.set(key, { value, expiresAt: Date.now() + ttl });
  }

  /** Get-or-fetch: returns cached value or calls factory, caches result. */
  async getOrFetch(
    key: string,
    factory: () => Promise<T>,
    ttlMs?: number
  ): Promise<T> {
    const cached = await this.get(key);
    if (cached !== undefined) return cached;
    const value = await factory();
    await this.set(key, value, ttlMs);
    return value;
  }

  async invalidate(key: string): Promise<void> {
    const kv = await kvStore();
    if (kv) {
      try {
        await kv.delete(this.kvKey(key));
      } catch {
        // KV error — fall through
      }
    }
    this.memStore.delete(key);
  }

  clear(): void {
    this.memStore.clear();
    // Note: KV keys expire via TTL; no bulk clear needed for safety
  }

  get size(): number {
    return this.memStore.size;
  }

  private gc(): void {
    const now = Date.now();
    if (now - this.lastGc < this.gcIntervalMs) return;
    this.lastGc = now;
    const expired: string[] = [];
    this.memStore.forEach((entry, key) => {
      if (now > entry.expiresAt) expired.push(key);
    });
    expired.forEach((k) => this.memStore.delete(k));
  }
}

// ── Shared cache instances ──────────────────────────────────────────────

/** Cache for ZIP → installer availability lookups (5 min TTL) */
export const zipCache = new TtlCache<unknown>(300_000, "zip");

/** Cache for installer profile lookups by ID/slug (5 min TTL) */
export const installerCache = new TtlCache<unknown>(300_000, "inst");

/**
 * Invalidate all installer cache entries for a given user.
 * Call after updating profile, pricing, or services config so
 * the /design page picks up changes immediately.
 */
export async function invalidateInstallerCacheForUser(
  userId: string,
  slug?: string | null,
  refSlug?: string | null,
): Promise<void> {
  await installerCache.invalidate(`id:${userId}`);
  if (slug) await installerCache.invalidate(`slug:${slug}`);
  if (refSlug) await installerCache.invalidate(`ref:${refSlug}`);
}
