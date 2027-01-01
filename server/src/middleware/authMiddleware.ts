import {
  createHash,
  createHmac,
  createPublicKey,
  timingSafeEqual,
  verify as verifySignature,
  type JsonWebKey as CryptoJsonWebKey,
  type KeyObject
} from "crypto";
import type { RequestHandler } from "express";
import { config } from "../config";
import { createSupabaseAuthClient, supabase } from "../services/supabase/client";
import { isRedisAvailable, redis, registerRedisCloseHook } from "../services/redis/cache";
import { ApiError } from "./errorHandler";
import type { AuthUser, Profile } from "../types";

const AUTH_CACHE_TTL_MS = 60_000;
const JWKS_CACHE_TTL_MS = 6 * 60 * 60_000;
const AUTH_INVALIDATE_CHANNEL = "auth:invalidate";
const AUTH_REVOKED_PREFIX = "auth:revoked:";

interface JwkEntry extends CryptoJsonWebKey {
  kid?: string;
  alg?: string;
}

interface VerifiedJwtClaims {
  sub: string;
  email: string;
  exp?: number;
  user_metadata?: Record<string, unknown>;
}

export interface AuthRedisAdapter {
  get: (key: string) => Promise<string | null>;
  setWithTtl: (key: string, value: string, ttlSeconds: number) => Promise<void>;
  publish: (channel: string, message: string) => Promise<void>;
  subscribe?: (channel: string, handler: (message: string) => void) => () => void;
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const extractRemainingJwtTtlSeconds = (token: string): number => {
  const parts = token.split(".");
  if (parts.length !== 3) return 3600;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { exp?: unknown };
    if (typeof payload.exp === "number" && Number.isFinite(payload.exp)) {
      return Math.max(1, Math.ceil(payload.exp - Date.now() / 1000));
    }
  } catch {
    // Fallback TTL when token cannot be decoded.
  }
  return 3600;
};

export const createAuthStateManager = (adapter?: AuthRedisAdapter | null) => {
  const localAuthCache = new Map<string, { user: AuthUser; expiresAt: number }>();
  const localRevokedTokens = new Map<string, number>();

  const evictLocal = (tokenHash?: string, userId?: string) => {
    if (tokenHash) {
      localAuthCache.delete(tokenHash);
    }
    if (userId) {
      for (const [key, entry] of localAuthCache.entries()) {
        if (entry.user.id === userId) localAuthCache.delete(key);
      }
    }
  };

  if (adapter?.subscribe) {
    adapter.subscribe(AUTH_INVALIDATE_CHANNEL, (rawMessage) => {
      try {
        const msg = JSON.parse(rawMessage) as { tokenHash?: string; userId?: string };
        evictLocal(msg.tokenHash, msg.userId);
      } catch {
        // Ignore malformed pub/sub message.
      }
    });
  }

  const getCachedUser = (token: string): AuthUser | null => {
    const key = hashToken(token);
    const entry = localAuthCache.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      localAuthCache.delete(key);
      return null;
    }
    return entry.user;
  };

  const setCachedUser = (token: string, user: AuthUser, expiresAtMs: number) => {
    if (localAuthCache.size > 500) {
      const firstKey = localAuthCache.keys().next().value;
      if (firstKey) localAuthCache.delete(firstKey);
    }
    localAuthCache.set(hashToken(token), { user, expiresAt: expiresAtMs });
  };

  const invalidateAuthCache = async (token?: string, userId?: string) => {
    const tokenHash = token ? hashToken(token) : undefined;
    evictLocal(tokenHash, userId);
    if (adapter) {
      await adapter
        .publish(AUTH_INVALIDATE_CHANNEL, JSON.stringify({ tokenHash, userId }))
        .catch(() => undefined);
    }
  };

  const revokeAuthToken = async (token?: string, userId?: string) => {
    const tokenHash = token ? hashToken(token) : undefined;
    evictLocal(tokenHash, userId);
    if (token && tokenHash) {
      const ttlSeconds = extractRemainingJwtTtlSeconds(token);
      localRevokedTokens.set(tokenHash, Date.now() + ttlSeconds * 1000);
      if (adapter) {
        await Promise.allSettled([
          adapter.setWithTtl(`${AUTH_REVOKED_PREFIX}${tokenHash}`, "1", ttlSeconds),
          adapter.publish(AUTH_INVALIDATE_CHANNEL, JSON.stringify({ tokenHash, userId }))
        ]);
      }
    } else if (adapter && userId) {
      await adapter.publish(AUTH_INVALIDATE_CHANNEL, JSON.stringify({ userId })).catch(() => undefined);
    }
  };

  const isTokenRevoked = async (tokenOrHash: string): Promise<boolean> => {
    const tokenHash = tokenOrHash.includes(".") ? hashToken(tokenOrHash) : tokenOrHash;
    const expiresAt = localRevokedTokens.get(tokenHash);
    if (expiresAt) {
      if (Date.now() < expiresAt) return true;
      localRevokedTokens.delete(tokenHash);
    }
    if (adapter) {
      try {
        const val = await adapter.get(`${AUTH_REVOKED_PREFIX}${tokenHash}`);
        if (val === "1") {
          localRevokedTokens.set(tokenHash, Date.now() + 60_000);
          return true;
        }
      } catch {
        // Fall back cleanly to local map on Redis failure.
      }
    }
    return false;
  };

  return {
    getCachedUser,
    setCachedUser,
    invalidateAuthCache,
    revokeAuthToken,
    isTokenRevoked
  };
};

const createLiveRedisAdapter = (): AuthRedisAdapter | null => {
  if (!redis) return null;
  const client = redis;
  let subscriber: ReturnType<typeof client.duplicate> | null = null;

  return {
    get: async (key) => (isRedisAvailable() ? client.get(key) : null),
    setWithTtl: async (key, value, ttlSeconds) => {
      if (!isRedisAvailable()) return;
      await client.set(key, value, "EX", ttlSeconds);
    },
    publish: async (channel, message) => {
      if (!isRedisAvailable()) return;
      await client.publish(channel, message);
    },
    subscribe: (channel, handler) => {
      if (config.nodeEnv === "test" || process.env.NODE_ENV === "test") {
        return () => undefined;
      }
      if (!subscriber) {
        subscriber = client.duplicate();
        subscriber.on("error", () => undefined);
        registerRedisCloseHook(async () => {
          if (!subscriber) return;
          try {
            await subscriber.quit();
          } catch {
            subscriber.disconnect();
          }
        });
        void subscriber
          .connect()
          .then(() => subscriber?.subscribe(channel))
          .catch(() => undefined);
      }
      const onMsg = (incomingChannel: string, payload: string) => {
        if (incomingChannel === channel) handler(payload);
      };
      subscriber.on("message", onMsg);
      return () => {
        subscriber?.off("message", onMsg);
      };
    }
  };
};

const defaultAuthState = createAuthStateManager(createLiveRedisAdapter());
const inflightAuth = new Map<string, Promise<AuthUser>>();

let jwksCache: { keys: Map<string, KeyObject>; expiresAt: number } | null = null;
let inflightJwks: Promise<Map<string, KeyObject>> | null = null;

export const invalidateAuthCache = (token?: string, userId?: string) => {
  void defaultAuthState.invalidateAuthCache(token, userId);
};

export const revokeAuthToken = (token?: string, userId?: string) => {
  void defaultAuthState.revokeAuthToken(token, userId);
};

export const revokeAuthTokenAsync = async (token?: string, userId?: string) =>
  defaultAuthState.revokeAuthToken(token, userId);

const fetchJwksKeys = async (forceRefresh = false): Promise<Map<string, KeyObject>> => {
  if (!forceRefresh && jwksCache && Date.now() < jwksCache.expiresAt) {
    return jwksCache.keys;
  }
  if (inflightJwks) return inflightJwks;

  inflightJwks = (async () => {
    try {
      const response = await fetch(`${config.supabaseUrl}/auth/v1/.well-known/jwks.json`, {
        signal: AbortSignal.timeout(4000)
      });
      if (!response.ok) {
        return jwksCache?.keys ?? new Map<string, KeyObject>();
      }
      const body = (await response.json()) as { keys?: JwkEntry[] };
      const map = new Map<string, KeyObject>();
      for (const jwk of body.keys ?? []) {
        if (!jwk.kid) continue;
        try {
          map.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
        } catch {
          // Ignore unsupported JWK entries.
        }
      }
      if (map.size > 0) {
        jwksCache = { keys: map, expiresAt: Date.now() + JWKS_CACHE_TTL_MS };
      }
      return map;
    } catch {
      return jwksCache?.keys ?? new Map<string, KeyObject>();
    } finally {
      inflightJwks = null;
    }
  })();

  return inflightJwks;
};

const decodeJsonSegment = (segment: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<string, unknown>;

const verifyJwtLocally = async (token: string): Promise<VerifiedJwtClaims | null> => {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new ApiError(401, "Invalid or expired token");
  }

  const [headerSeg, payloadSeg, sigSeg] = parts;
  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = decodeJsonSegment(headerSeg) as { alg?: string; kid?: string };
    payload = decodeJsonSegment(payloadSeg);
  } catch {
    throw new ApiError(401, "Invalid or expired token");
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === "number" && payload.exp <= nowSeconds) {
    throw new ApiError(401, "Invalid or expired token");
  }
  if (typeof payload.nbf === "number" && payload.nbf > nowSeconds + 5) {
    throw new ApiError(401, "Invalid or expired token");
  }

  const expectedIssuer = `${config.supabaseUrl.replace(/\/+$/, "")}/auth/v1`;
  if (payload.iss !== expectedIssuer) {
    throw new ApiError(401, "Invalid or expired token");
  }

  const audValid =
    payload.aud === "authenticated" || (Array.isArray(payload.aud) && payload.aud.includes("authenticated"));
  if (!audValid || payload.role !== "authenticated") {
    throw new ApiError(401, "Invalid or expired token");
  }

  const signingInput = Buffer.from(`${headerSeg}.${payloadSeg}`, "utf8");
  const signature = Buffer.from(sigSeg, "base64url");

  let verified = false;

  if (header.alg === "HS256") {
    const jwtSecret = process.env.SUPABASE_JWT_SECRET || config.supabaseJwtSecret;
    if (!jwtSecret) {
      throw new ApiError(401, "Invalid or expired token");
    }
    const expected = createHmac("sha256", jwtSecret).update(signingInput).digest();
    verified = expected.length === signature.length && timingSafeEqual(expected, signature);
    if (!verified) {
      throw new ApiError(401, "Invalid or expired token");
    }
  } else if ((header.alg === "ES256" || header.alg === "RS256") && header.kid) {
    let keys = await fetchJwksKeys(false);
    let key = keys.get(header.kid);
    if (!key) {
      keys = await fetchJwksKeys(true);
      key = keys.get(header.kid);
    }
    if (!key) {
      return null; // Fall back to Supabase auth API if JWKS unavailable.
    }
    verified =
      header.alg === "ES256"
        ? verifySignature("sha256", signingInput, { key, dsaEncoding: "ieee-p1363" }, signature)
        : verifySignature("sha256", signingInput, key, signature);
    if (!verified) {
      throw new ApiError(401, "Invalid or expired token");
    }
  } else {
    return null;
  }

  if (typeof payload.sub !== "string" || typeof payload.email !== "string" || !payload.email) {
    return null;
  }

  return {
    sub: payload.sub,
    email: payload.email,
    exp: typeof payload.exp === "number" ? payload.exp : undefined,
    user_metadata:
      payload.user_metadata && typeof payload.user_metadata === "object"
        ? (payload.user_metadata as Record<string, unknown>)
        : {}
  };
};

const readMockReportEmailPreference = (metadata: Record<string, unknown> | undefined) => {
  const value = metadata?.mock_report_emails_enabled;
  return typeof value === "boolean" ? value : true;
};

const metadataString = (metadata: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return null;
};

const resolveAuthUser = async (token: string): Promise<AuthUser> => {
  let userId: string | undefined;
  let userEmail: string | undefined;
  let authMetadata: Record<string, unknown> = {};
  let expiresAtMs = Date.now() + AUTH_CACHE_TTL_MS;

  const localClaims = await verifyJwtLocally(token);
  if (localClaims) {
    userId = localClaims.sub;
    userEmail = localClaims.email;
    authMetadata = localClaims.user_metadata ?? {};
    if (localClaims.exp) {
      expiresAtMs = Math.min(expiresAtMs, localClaims.exp * 1000);
    }
  } else {
    const authClient = createSupabaseAuthClient();
    const { data, error } = await authClient.auth.getUser(token);
    if (error) {
      const status = (error as { status?: number }).status;
      if (!status || status >= 500 || error.name === "AuthRetryableFetchError") {
        throw new ApiError(503, "Authentication service temporarily unreachable");
      }
      throw new ApiError(401, "Invalid or expired token");
    }
    if (!data.user?.id || !data.user.email) {
      throw new ApiError(401, "Invalid or expired token");
    }
    userId = data.user.id;
    userEmail = data.user.email;
    authMetadata = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  }

  const { data: initialProfile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();
  let profile = initialProfile;

  if (profileError && (profileError as { code?: string }).code !== "PGRST116") {
    throw new ApiError(503, "Profile temporarily unavailable");
  }

  if (!profile) {
    const { data: createdProfile, error: createProfileError } = await supabase
      .from("profiles")
      .upsert(
        {
          id: userId,
          email: userEmail,
          full_name: metadataString(authMetadata, ["full_name", "name"]),
          avatar_url: metadataString(authMetadata, ["avatar_url", "picture"])
        },
        { onConflict: "id", ignoreDuplicates: true }
      )
      .select("*")
      .single();

    if (createProfileError || !createdProfile) {
      throw new ApiError(503, "Profile temporarily unavailable");
    }

    profile = createdProfile;
  }

  if ((profile as { deletion_requested_at?: string | null }).deletion_requested_at) {
    throw new ApiError(403, "Account deletion is in progress");
  }

  if (
    profile.plan === "pro" &&
    profile.paid_until &&
    Date.parse(profile.paid_until) <= Date.now() &&
    !profile.stripe_subscription_id
  ) {
    await supabase
      .from("profiles")
      .update({ plan: "free" })
      .eq("id", userId)
      .eq("paid_until", profile.paid_until)
      .eq("plan", "pro")
      .is("stripe_subscription_id", null);
    profile.plan = "free";
  }
  const enrichedProfile = {
    ...profile,
    mock_report_emails_enabled: readMockReportEmailPreference(authMetadata)
  } as Profile;

  const authUser: AuthUser = {
    id: userId,
    email: userEmail,
    accessToken: token,
    authMetadata,
    profile: enrichedProfile
  };

  defaultAuthState.setCachedUser(token, authUser, expiresAtMs);

  return authUser;
};

export const warmAuthJwks = () => {
  void fetchJwksKeys(false).catch(() => undefined);
};

export const authMiddleware: RequestHandler = async (req, _res, next) => {
  try {
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;

    if (!token) {
      throw new ApiError(401, "Missing bearer token");
    }

    const cacheKey = hashToken(token);
    if (await defaultAuthState.isTokenRevoked(cacheKey)) {
      throw new ApiError(401, "Invalid or expired token");
    }
    const cached = defaultAuthState.getCachedUser(token);
    if (cached) {
      if (cached.profile.account_status === "suspended" && !/\/logout\/?$/.test(req.path)) {
        throw new ApiError(403, "Account suspended", { code: "ACCOUNT_SUSPENDED" });
      }
      req.user = cached;
      return next();
    }

    let pending = inflightAuth.get(cacheKey);
    if (!pending) {
      pending = resolveAuthUser(token).finally(() => {
        inflightAuth.delete(cacheKey);
      });
      inflightAuth.set(cacheKey, pending);
    }

    const resolved = await pending;
    if (resolved.profile.account_status === "suspended" && !/\/logout\/?$/.test(req.path)) {
      throw new ApiError(403, "Account suspended", { code: "ACCOUNT_SUSPENDED" });
    }
    req.user = resolved;
    next();
  } catch (error) {
    next(error);
  }
};

export const requireUser = (req: Parameters<RequestHandler>[0]) => {
  if (!req.user) {
    throw new ApiError(401, "Authentication required");
  }
  return req.user;
};
