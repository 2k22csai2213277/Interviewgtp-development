import type { NextFunction, Request, Response } from "express";
import rateLimit, { type IncrementResponse, type Store } from "express-rate-limit";
import { recordRateLimitHit } from "../lib/metrics";
import { isRedisAvailable, redis } from "../services/redis/cache";

export interface RateLimitRedisClient {
  eval: (script: string, numKeys: number, ...args: string[]) => Promise<unknown>;
  decr?: (key: string) => Promise<number>;
  del?: (key: string) => Promise<number>;
}

const LUA_INCR_EXPIRE_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return { count, ttl }
`.trim();

/**
 * Distributed sliding/fixed-window rate-limit store backed by atomic Redis Lua execution.
 * NOTE: When Redis is unavailable or REDIS_URL is unset, the in-memory Map fallback is
 * strictly per-instance and does not coordinate counts across multiple API replicas.
 */
export class HybridWindowStore implements Store {
  prefix: string;
  windowMs = 60_000;
  private localHits = new Map<string, { count: number; resetAt: number }>();
  private redisClient?: RateLimitRedisClient | null;
  private availableCheck: () => boolean;

  constructor(
    prefix: string,
    redisClient?: RateLimitRedisClient | null,
    availableCheck: () => boolean = () => isRedisAvailable()
  ) {
    this.prefix = prefix;
    this.redisClient = redisClient;
    this.availableCheck = availableCheck;
  }

  init(options: { windowMs: number }) {
    this.windowMs = options.windowMs;
  }

  private incrementLocal(key: string): IncrementResponse {
    const now = Date.now();
    const existing = this.localHits.get(key);
    if (!existing || now >= existing.resetAt) {
      const resetAt = now + this.windowMs;
      this.localHits.set(key, { count: 1, resetAt });
      return { totalHits: 1, resetTime: new Date(resetAt) };
    }
    existing.count += 1;
    return { totalHits: existing.count, resetTime: new Date(existing.resetAt) };
  }

  async increment(key: string): Promise<IncrementResponse> {
    const client = this.redisClient !== undefined ? this.redisClient : (redis as RateLimitRedisClient | null);
    if (!this.availableCheck() || !client) {
      return this.incrementLocal(key);
    }

    try {
      const redisKey = `${this.prefix}${key}`;
      const result = (await client.eval(LUA_INCR_EXPIRE_SCRIPT, 1, redisKey, String(this.windowMs))) as [
        number | string,
        number | string
      ];
      const totalHits = Number(result?.[0] ?? 1);
      const ttl = Number(result?.[1] ?? this.windowMs);
      const resetTime = new Date(Date.now() + (ttl > 0 ? ttl : this.windowMs));
      return { totalHits, resetTime };
    } catch {
      return this.incrementLocal(key);
    }
  }

  async decrement(key: string): Promise<void> {
    const existing = this.localHits.get(key);
    if (existing && existing.count > 0) existing.count -= 1;

    const client = this.redisClient !== undefined ? this.redisClient : (redis as RateLimitRedisClient | null);
    if (this.availableCheck() && client?.decr) {
      await client.decr(`${this.prefix}${key}`).catch(() => undefined);
    }
  }

  async resetKey(key: string): Promise<void> {
    this.localHits.delete(key);
    const client = this.redisClient !== undefined ? this.redisClient : (redis as RateLimitRedisClient | null);
    if (this.availableCheck() && client?.del) {
      await client.del(`${this.prefix}${key}`).catch(() => undefined);
    }
  }
}

const rateLimitHandler =
  (prefix: string, message: string) =>
  (_req: Request, res: Response, _next: NextFunction, options: { statusCode: number; windowMs: number }) => {
    recordRateLimitHit(prefix);
    if (!res.getHeader("Retry-After")) {
      const resetHeader = Number(res.getHeader("RateLimit-Reset"));
      const retryAfterSeconds =
        Number.isFinite(resetHeader) && resetHeader > 0
          ? Math.ceil(resetHeader)
          : Math.max(1, Math.ceil(options.windowMs / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
    }
    res.status(options.statusCode).json({ error: message });
  };

const createUserLimiter = (input: { prefix: string; windowMs: number; limit: number; message: string }) =>
  rateLimit({
    windowMs: input.windowMs,
    limit: input.limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.user?.id ?? req.ip ?? "anonymous",
    store: new HybridWindowStore(input.prefix),
    handler: rateLimitHandler(input.prefix, input.message)
  });

export const evaluateLimiter = createUserLimiter({
  prefix: "rl:evaluate:",
  windowMs: 60_000,
  limit: 30,
  message: "Too many evaluation requests. Try again in a minute."
});

export const mockInterviewLimiter = createUserLimiter({
  prefix: "rl:mock:",
  windowMs: 60_000,
  limit: 12,
  message: "Too many mock interview AI requests. Take a short pause and try again."
});

export const resumeUploadLimiter = createUserLimiter({
  prefix: "rl:resume:",
  windowMs: 15 * 60_000,
  limit: 6,
  message: "Too many resume uploads. Try again in a few minutes."
});

export const sessionMutationLimiter = createUserLimiter({
  prefix: "rl:sessions:",
  windowMs: 60_000,
  limit: 20,
  message: "Too many session requests. Try again in a minute."
});

export const codeRunLimiter = createUserLimiter({
  prefix: "rl:code:",
  windowMs: 60_000,
  limit: 25,
  message: "Too many code executions. Wait a few seconds and try again."
});

export const globalApiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.ip ?? "anonymous",
  store: new HybridWindowStore("rl:global:"),
  handler: rateLimitHandler("rl:global:", "Too many requests from this IP. Please slow down.")
});

const getEmailKey = (req: Request) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  return email || "no-email";
};

export const signupLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.ip ?? "anonymous",
  store: new HybridWindowStore("rl:auth:signup:"),
  handler: rateLimitHandler("rl:auth:signup:", "Too many registration attempts. Try again later.")
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => `${req.ip ?? "anonymous"}:${getEmailKey(req)}`,
  store: new HybridWindowStore("rl:auth:login:"),
  handler: rateLimitHandler("rl:auth:login:", "Too many login attempts. Try again in 15 minutes.")
});

export const refreshLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.ip ?? "anonymous",
  store: new HybridWindowStore("rl:auth:refresh:"),
  handler: rateLimitHandler("rl:auth:refresh:", "Too many token refresh requests. Try again later.")
});

export const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => `${req.ip ?? "anonymous"}:${getEmailKey(req)}`,
  store: new HybridWindowStore("rl:auth:reset:"),
  handler: rateLimitHandler("rl:auth:reset:", "Too many password reset requests. Try again later.")
});

export const timezoneChangeLimiter = createUserLimiter({
  prefix: "rl:auth:timezone:",
  windowMs: 24 * 60 * 60_000,
  limit: 3,
  message: "Too many timezone updates. You can change your timezone up to 3 times per day."
});

export const adminReadLimiter = createUserLimiter({
  prefix: "rl:admin:read:",
  windowMs: 60_000,
  limit: 60,
  message: "Too many admin read requests. Slow down and try again shortly."
});

export const adminMutationLimiter = createUserLimiter({
  prefix: "rl:admin:write:",
  windowMs: 60_000,
  limit: 20,
  message: "Too many admin changes. Wait a minute before retrying."
});

export const adminExportLimiter = createUserLimiter({
  prefix: "rl:admin:export:",
  windowMs: 60 * 60_000,
  limit: 5,
  message: "Admin export limit reached. Try again in an hour."
});
