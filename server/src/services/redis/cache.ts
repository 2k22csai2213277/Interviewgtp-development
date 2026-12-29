import Redis from "ioredis";
import { config } from "../../config";
import { logger } from "../../lib/logger";

const MEMORY_CACHE_MAX_ENTRIES = 300;
const memoryCache = new Map<string, { value: string; expiresAt: number }>();

let redisDisabledUntil = 0;
let lastWarnAt = 0;

export const redis = config.redisUrl
  ? new Redis(config.redisUrl, {
      connectTimeout: 1200,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: false,
      enableReadyCheck: false,
      lazyConnect: true,
      retryStrategy: () => null
    })
  : null;

const markRedisUnavailable = (reason?: string) => {
  redisDisabledUntil = Date.now() + 60_000;
  const now = Date.now();
  if (now - lastWarnAt > 30_000) {
    lastWarnAt = now;
    logger.warn(
      { reason: reason ?? "connection failed" },
      "Redis unavailable; using in-memory cache fallback"
    );
  }
};

redis?.on("error", (error) => {
  markRedisUnavailable(error.message);
});

export const isRedisAvailable = () =>
  Boolean(redis && Date.now() >= redisDisabledUntil && redis.status === "ready");

const setMemory = (key: string, serialized: string, ttlSeconds: number) => {
  if (memoryCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, {
    value: serialized,
    expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000
  });
};

const getMemory = <T>(key: string): T | null => {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return JSON.parse(entry.value) as T;
};

// Trigger a single non-blocking background connection attempt at startup if configured.
if (redis) {
  void redis.connect().catch((error: Error) => {
    markRedisUnavailable(error.message);
  });
}

export const cache = {
  async getJson<T>(key: string): Promise<T | null> {
    const local = getMemory<T>(key);
    if (local !== null) return local;
    if (!isRedisAvailable() || !redis) return null;

    try {
      const value = await redis.get(key);
      if (!value) return null;
      setMemory(key, value, 60);
      return JSON.parse(value) as T;
    } catch (error) {
      markRedisUnavailable(error instanceof Error ? error.message : String(error));
      return null;
    }
  },

  async setJson(key: string, value: unknown, ttlSeconds: number) {
    const serialized = JSON.stringify(value);
    setMemory(key, serialized, Math.min(ttlSeconds, 120));
    if (!isRedisAvailable() || !redis) return;

    try {
      await redis.set(key, serialized, "EX", ttlSeconds);
    } catch (error) {
      markRedisUnavailable(error instanceof Error ? error.message : String(error));
    }
  },

  async del(key: string) {
    memoryCache.delete(key);
    if (!isRedisAvailable() || !redis) return;
    try {
      await redis.del(key);
    } catch {
      // Cache is best-effort.
    }
  },

  clearPrefix(prefix: string) {
    for (const key of memoryCache.keys()) {
      if (key.startsWith(prefix)) memoryCache.delete(key);
    }
  }
};

const closeHooks: Array<() => Promise<void>> = [];

export const registerRedisCloseHook = (hook: () => Promise<void>) => {
  closeHooks.push(hook);
};

export const pingRedis = async (): Promise<boolean> => {
  if (!redis) return true;
  try {
    const res = await redis.ping();
    return res === "PONG";
  } catch {
    return false;
  }
};

export const closeRedis = async (): Promise<void> => {
  await Promise.allSettled(closeHooks.map((hook) => hook()));
  if (!redis) return;
  try {
    await redis.quit();
  } catch {
    redis.disconnect();
  }
};
