import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";
import * as authMod from "../src/middleware/authMiddleware";
import type { AuthUser } from "../src/types";

const signJwtWithExp = (expOffsetSec: number, sub = "user-dist-1") => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      sub,
      email: "dist@example.com",
      role: "authenticated",
      aud: "authenticated",
      exp: Math.floor(Date.now() / 1000) + expOffsetSec
    })
  ).toString("base64url");
  const sig = createHmac("sha256", "dummy-secret").update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
};

describe("B2: Distributed Redis token revocation & cache invalidation across instances", () => {
  it("shares token revocations (with remaining-life TTL) and cache invalidation pub/sub across two simulated instances", async () => {
    expect(typeof (authMod as Record<string, unknown>).createAuthStateManager).toBe("function");
    const createAuthStateManager = (authMod as unknown as {
      createAuthStateManager: (adapter?: unknown) => {
        setCachedUser: (token: string, user: AuthUser, expiresAtMs: number) => void;
        getCachedUser: (token: string) => AuthUser | null;
        invalidateAuthCache: (token?: string, userId?: string) => Promise<void> | void;
        revokeAuthToken: (token?: string, userId?: string) => Promise<void> | void;
        isTokenRevoked: (tokenOrHash: string) => Promise<boolean>;
      };
    }).createAuthStateManager;

    const kv = new Map<string, { value: string; ttlSeconds: number }>();
    const subscribers = new Map<string, Set<(msg: string) => void>>();

    const makeAdapter = () => ({
      get: async (key: string) => kv.get(key)?.value ?? null,
      setWithTtl: async (key: string, value: string, ttlSeconds: number) => {
        kv.set(key, { value, ttlSeconds });
      },
      publish: async (channel: string, message: string) => {
        for (const cb of subscribers.get(channel) ?? []) {
          cb(message);
        }
      },
      subscribe: (channel: string, cb: (message: string) => void) => {
        if (!subscribers.has(channel)) subscribers.set(channel, new Set());
        subscribers.get(channel)!.add(cb);
        return () => subscribers.get(channel)?.delete(cb);
      }
    });

    const instanceA = createAuthStateManager(makeAdapter());
    const instanceB = createAuthStateManager(makeAdapter());

    const token = signJwtWithExp(420, "user-b2-1");
    const fakeUser = {
      id: "user-b2-1",
      email: "dist@example.com",
      accessToken: token,
      authMetadata: {},
      profile: { id: "user-b2-1", email: "dist@example.com", plan: "free" }
    } as AuthUser;

    instanceA.setCachedUser(token, fakeUser, Date.now() + 60_000);
    instanceB.setCachedUser(token, fakeUser, Date.now() + 60_000);
    expect(instanceB.getCachedUser(token)?.id).toBe("user-b2-1");

    // Invalidate on instance A -> instance B must also evict via pub/sub
    await instanceA.invalidateAuthCache(undefined, "user-b2-1");
    expect(instanceA.getCachedUser(token)).toBeNull();
    expect(instanceB.getCachedUser(token)).toBeNull();

    // Re-cache on instance B, then revoke on instance A -> B rejects and Redis stores TTL ~= remaining JWT life (<=420s)
    instanceB.setCachedUser(token, fakeUser, Date.now() + 60_000);
    await instanceA.revokeAuthToken(token, "user-b2-1");
    expect(instanceB.getCachedUser(token)).toBeNull();
    expect(await instanceB.isTokenRevoked(token)).toBe(true);

    const stored = Array.from(kv.entries()).find(([k]) => k.startsWith("auth:revoked:"));
    expect(stored).toBeTruthy();
    expect(stored![1].ttlSeconds).toBeGreaterThan(300);
    expect(stored![1].ttlSeconds).toBeLessThanOrEqual(421);

    // Memory fallback when Redis adapter is absent
    const memOnly = createAuthStateManager(null);
    memOnly.setCachedUser(token, fakeUser, Date.now() + 60_000);
    await memOnly.revokeAuthToken(token, "user-b2-1");
    expect(memOnly.getCachedUser(token)).toBeNull();
    expect(await memOnly.isTokenRevoked(token)).toBe(true);
  });
});
