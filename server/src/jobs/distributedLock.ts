import crypto from "crypto";
import { logger } from "../lib/logger";
import { isRedisAvailable, redis } from "../services/redis/cache";
import { supabase } from "../services/supabase/client";

const REDIS_UNLOCK_LUA =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';

export const withDistributedLock = async <T>(
  lockKey: string,
  ttlMs: number,
  fn: () => Promise<T>
): Promise<{ acquired: true; result: T } | { acquired: false }> => {
  const holderId = `${process.pid}:${crypto.randomUUID()}`;
  const normalizedTtl = Math.max(1_000, Math.trunc(ttlMs));

  if (isRedisAvailable() && redis) {
    const redisKey = `lock:${lockKey}`;
    try {
      const ok = await redis.set(redisKey, holderId, "PX", normalizedTtl, "NX");
      if (ok !== "OK") {
        return { acquired: false };
      }
      try {
        return { acquired: true, result: await fn() };
      } finally {
        await redis.eval(REDIS_UNLOCK_LUA, 1, redisKey, holderId).catch(() => undefined);
      }
    } catch (error) {
      logger.warn(
        { lockKey, reason: error instanceof Error ? error.message : String(error) },
        "Redis lock error; falling back to Postgres lease"
      );
    }
  }

  const { data: acquired, error } = await supabase.rpc("try_acquire_worker_lease", {
    p_lock_key: lockKey,
    p_holder_id: holderId,
    p_ttl_ms: normalizedTtl
  });

  if (error) {
    logger.warn({ lockKey, reason: error.message }, "Postgres worker lease check failed");
    return { acquired: false };
  }
  if (!acquired) {
    return { acquired: false };
  }

  try {
    return { acquired: true, result: await fn() };
  } finally {
    try {
      await supabase.rpc("release_worker_lease", {
        p_lock_key: lockKey,
        p_holder_id: holderId
      });
    } catch {
      // Best-effort lease release; expires via TTL if unreachable.
    }
  }
};
