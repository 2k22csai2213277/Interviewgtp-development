import { describe, expect, it, vi } from "vitest";
import { HybridWindowStore } from "../src/middleware/rateLimiter";

describe("B4 atomic Redis Lua rate limiter", () => {
  it("executes a single atomic eval script (INCR + PEXPIRE on count=1 + PTTL) without multi-command pipeline races", async () => {
    const storeState = new Map<string, { count: number; ttlMs: number }>();
    const evalSpy = vi.fn(async (script: string, numKeys: number, key: string, windowMsRaw: string) => {
      expect(script).toContain('redis.call("INCR", KEYS[1])');
      expect(script).toContain("count == 1");
      expect(script).toContain('redis.call("PEXPIRE"');
      expect(script).toContain('redis.call("PTTL"');
      expect(numKeys).toBe(1);

      const windowMs = Number(windowMsRaw);
      const current = storeState.get(key) ?? { count: 0, ttlMs: -1 };
      current.count += 1;
      if (current.count === 1) {
        current.ttlMs = windowMs;
      }
      storeState.set(key, current);
      return [current.count, current.ttlMs];
    });

    const pipelineSpy = vi.fn();
    const pexpireSpy = vi.fn();

    const store = new HybridWindowStore(
      "rl:test:",
      {
        eval: evalSpy,
        pipeline: pipelineSpy,
        pexpire: pexpireSpy
      } as never,
      () => true
    );
    store.init({ windowMs: 60_000 });

    const first = await store.increment("user-1");
    const second = await store.increment("user-1");

    expect(first.totalHits).toBe(1);
    expect(second.totalHits).toBe(2);
    expect(evalSpy).toHaveBeenCalledTimes(2);
    expect(pipelineSpy).not.toHaveBeenCalled();
    expect(pexpireSpy).not.toHaveBeenCalled();
  });

  it("falls back to per-instance in-memory tracking when Redis is unavailable", async () => {
    const evalSpy = vi.fn(async () => {
      throw new Error("Redis connection closed");
    });

    const store = new HybridWindowStore("rl:fallback:", { eval: evalSpy } as never, () => true);
    store.init({ windowMs: 30_000 });

    const hit1 = await store.increment("user-2");
    const hit2 = await store.increment("user-2");

    expect(hit1.totalHits).toBe(1);
    expect(hit2.totalHits).toBe(2);
    expect(evalSpy).toHaveBeenCalledTimes(2);
  });
});
