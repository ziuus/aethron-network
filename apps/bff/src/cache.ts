export interface Cache {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  delByPrefix(prefix: string): Promise<void>;
  readonly kind: string;
}

export class MemoryCache implements Cache {
  readonly kind = 'memory';
  private readonly entries = new Map<string, { value: string; expiresAt: number }>();

  async get(key: string): Promise<string | undefined> {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    this.entries.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const key of this.entries.keys()) if (key.startsWith(prefix)) this.entries.delete(key);
  }
}

interface RedisLike {
  isOpen?: boolean;
  connect(): Promise<unknown>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options: { EX: number }): Promise<unknown>;
  scanIterator(options: { MATCH: string; COUNT: number }): AsyncIterable<string | string[]>;
  del(keys: string[]): Promise<unknown>;
}

/** Redis cache that degrades to an in-process cache when Redis is unavailable. */
export class ResilientCache implements Cache {
  get kind() {
    return this.healthy ? 'redis' : 'memory fallback';
  }
  private readonly fallback = new MemoryCache();
  private healthy = true;

  constructor(private readonly redis: RedisLike) {}

  private async ensure(): Promise<boolean> {
    if (!this.healthy) return false;
    try {
      if (!this.redis.isOpen) await this.redis.connect();
      return true;
    } catch {
      this.healthy = false;
      return false;
    }
  }

  async get(key: string): Promise<string | undefined> {
    if (await this.ensure()) {
      try {
        return (await this.redis.get(key)) ?? undefined;
      } catch {
        this.healthy = false;
      }
    }
    return this.fallback.get(key);
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    if (await this.ensure()) {
      try {
        await this.redis.set(key, value, { EX: ttlSeconds });
        return;
      } catch {
        this.healthy = false;
      }
    }
    await this.fallback.set(key, value, ttlSeconds);
  }

  async delByPrefix(prefix: string): Promise<void> {
    if (await this.ensure()) {
      try {
        const keys: string[] = [];
        for await (const chunk of this.redis.scanIterator({ MATCH: `${prefix}*`, COUNT: 100 })) {
          if (Array.isArray(chunk)) keys.push(...chunk);
          else keys.push(chunk);
        }
        if (keys.length) await this.redis.del(keys);
      } catch {
        this.healthy = false;
      }
    }
    await this.fallback.delByPrefix(prefix);
  }
}
