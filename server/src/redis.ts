import Redis from "ioredis";
import { config } from "./config";

/**
 * Redis client used for caching, rate limiting and OAuth state.
 * The app degrades gracefully (in-memory fallbacks) when Redis is
 * unavailable, so the API keeps working during a Redis outage.
 */
export const redis = new Redis(config.redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  retryStrategy: (times) => Math.min(times * 500, 5000),
});

export async function connectRedis(): Promise<void> {
  try {
    await redis.connect();
  } catch {
    // Redis is optional — the app continues with degraded behavior.
    console.warn("[redis] connection failed, running without Redis");
  }
}

export function redisReady(): boolean {
  return redis.status === "ready";
}

/** Get a cached JSON value; returns null on miss or Redis failure. */
export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    if (!redisReady()) return null;
    const raw = await redis.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Store a JSON value with a TTL (seconds). */
export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  try {
    if (!redisReady()) return;
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch {
    /* no-op */
  }
}

export async function cacheDel(key: string): Promise<void> {
  try {
    if (!redisReady()) return;
    await redis.del(key);
  } catch {
    /* no-op */
  }
}
