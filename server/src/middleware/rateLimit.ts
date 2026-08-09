import rateLimit from "express-rate-limit";
import { redis, redisReady } from "../redis";

interface StoreEntry {
  totalHits: number;
  resetTime: Date;
}

/**
 * Redis-backed store with an in-memory fallback, so rate limiting
 * still works (per-instance) if Redis is unavailable.
 */
function createHybridStore(windowMs: number) {
  const memory = new Map<string, StoreEntry>();
  let timer: NodeJS.Timeout | null = null;

  function sweep() {
    const now = Date.now();
    for (const [k, v] of memory) if (v.resetTime.getTime() <= now) memory.delete(k);
  }

  return {
    // NOTE: express-rate-limit v7 uses the promise-based `increment` method.
    // (A store exposing legacy `incr` is treated as callback-based and hangs.)
    async increment(key: string): Promise<StoreEntry> {
      // Try Redis first.
      if (redisReady()) {
        try {
          const hits = await redis.incr(key);
          if (hits === 1) await redis.pexpire(key, windowMs);
          return { totalHits: hits, resetTime: new Date(Date.now() + windowMs) };
        } catch {
          /* fall through to memory */
        }
      }
      sweep();
      const now = new Date();
      const existing = memory.get(key);
      if (existing && existing.resetTime.getTime() > now.getTime()) {
        existing.totalHits += 1;
        return existing;
      }
      const entry: StoreEntry = { totalHits: 1, resetTime: new Date(now.getTime() + windowMs) };
      memory.set(key, entry);
      if (!timer) timer = setInterval(sweep, 60_000).unref();
      return entry;
    },
    async decrement(key: string): Promise<void> {
      if (redisReady()) {
        try {
          await redis.decr(key);
          return;
        } catch {
          /* fall through */
        }
      }
      const existing = memory.get(key);
      if (existing) existing.totalHits = Math.max(0, existing.totalHits - 1);
    },
    async resetKey(key: string): Promise<void> {
      if (redisReady()) {
        try {
          await redis.del(key);
        } catch {
          /* no-op */
        }
      }
      memory.delete(key);
    },
  };
}

/**
 * Factory for per-route rate limiters.
 * `windowMs` in milliseconds, `max` = allowed requests per window.
 */
export function rateLimiter(opts: { windowMs: number; max: number; keyPrefix: string }) {
  return rateLimit({
    windowMs: opts.windowMs,
    limit: opts.max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    store: createHybridStore(opts.windowMs),
    keyGenerator: (req) => `${opts.keyPrefix}:${req.ip ?? "unknown"}`,
    handler: (_req, res) => {
      res.status(429).json({
        error: { code: "RATE_LIMITED", message: "Too many requests, please try again later." },
      });
    },
  });
}
