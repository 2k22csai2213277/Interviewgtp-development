import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";
import { config } from "../../config";

const GET_ATTEMPT_TIMEOUT_MS = 4500;

const resilientFetch: typeof fetch = async (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const isIdempotent = method === "GET" || method === "HEAD";
  if (!isIdempotent || init?.signal?.aborted) {
    return fetch(input, init);
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const attemptSignal = AbortSignal.timeout(GET_ATTEMPT_TIMEOUT_MS);
    const signal = init?.signal ? AbortSignal.any([init.signal, attemptSignal]) : attemptSignal;
    try {
      const response = await fetch(input, { ...init, signal });
      if (response.status >= 500 && attempt === 0) {
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (init?.signal?.aborted || attempt === 1) {
        throw error;
      }
    }
  }

  throw lastError;
};

const authOptions = {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false
  },
  global: {
    fetch: resilientFetch
  },
  realtime: {
    transport: WebSocket
  }
} as Parameters<typeof createClient>[2];

export const supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, authOptions);

export const createSupabaseAuthClient = () =>
  createClient(config.supabaseUrl, config.supabaseServiceRoleKey, authOptions);

export const assertSupabaseConfigured = () => {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }
};
