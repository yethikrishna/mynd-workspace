// A small in-process LRU for Gmail reads. Entries carry an optional version
// (a thread's historyId) and an expiry; either can reject a stale entry.

type Entry<T> = {
  value: T;
  version?: string;
  expiresAt: number;
  size: number;
};

export type CacheOptions = {
  maxEntries?: number;
  maxSize?: number;
  now?: () => number;
};

export class ResponseCache<T = unknown> {
  private readonly entries = new Map<string, Entry<T>>();
  private size = 0;
  private readonly maxEntries: number;
  private readonly maxSize: number;
  private readonly now: () => number;

  constructor(options: CacheOptions = {}) {
    this.maxEntries = options.maxEntries ?? 5000;
    this.maxSize = options.maxSize ?? Number.POSITIVE_INFINITY;
    this.now = options.now ?? Date.now;
  }

  get(key: string, version?: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (
      entry.expiresAt <= this.now() ||
      (version !== undefined && entry.version !== version)
    ) {
      this.delete(key);
      return undefined;
    }
    // Refresh recency.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(
    key: string,
    value: T,
    { ttlMs, version, size = 1 }: { ttlMs: number; version?: string; size?: number },
  ) {
    if (size > this.maxSize) return;
    this.delete(key);
    this.entries.set(key, {
      value,
      version,
      expiresAt: this.now() + ttlMs,
      size,
    });
    this.size += size;
    while (
      this.entries.size > this.maxEntries ||
      this.size > this.maxSize
    ) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.delete(oldest);
    }
  }

  delete(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.size -= entry.size;
    this.entries.delete(key);
  }

  deletePrefix(prefix: string) {
    for (const key of [...this.entries.keys()]) {
      if (key.startsWith(prefix)) this.delete(key);
    }
  }
}
