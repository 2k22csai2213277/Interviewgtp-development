import axios from "axios";
import { wakeRender } from "./renderWake";
import toast from "react-hot-toast";
import { supabase } from "../lib/supabase";
import { useAuthStore } from "../store/authStore";

declare module "axios" {
  export interface AxiosRequestConfig {
    showToast?: boolean;
    _retriedAuth?: boolean;
    _retriedWake?: boolean;
  }
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:4000",
  timeout: 30_000,
  headers: {
    "Content-Type": "application/json"
  }
});

let refreshInFlight: Promise<string | null> | null = null;

const getCurrentAccessToken = async (): Promise<string | null> => {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? useAuthStore.getState().session?.access_token ?? null;
};

export const refreshSessionFromSupabase = async (): Promise<string | null> => {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = supabase.auth
    .refreshSession()
    .then(({ data, error }) => {
      if (error || !data.session?.access_token) return null;
      useAuthStore.getState().setSession(data.session);
      return data.session.access_token;
    })
    .catch(() => null)
    .finally(() => {
      refreshInFlight = null;
    });

  return refreshInFlight;
};

api.interceptors.request.use(async (config) => {
  const token = await getCurrentAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (config.data instanceof FormData) {
    delete config.headers["Content-Type"];
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config as
      (typeof error.config & { _retriedAuth?: boolean; showToast?: boolean }) | undefined;
    const status = error.response?.status as number | undefined;

    if (
      config?.method === "get" &&
      !config._retriedWake &&
      ([502, 503, 504].includes(status ?? 0) ||
        error.code === "ERR_NETWORK" ||
        error.code === "ECONNABORTED") &&
      !config.signal?.aborted &&
      (await wakeRender(config.baseURL ?? "")) &&
      !config.signal?.aborted
    ) {
      config._retriedWake = true;
      return api.request(config);
    }

    if (status === 401 && config && !config._retriedAuth) {
      config._retriedAuth = true;
      const freshToken = await refreshSessionFromSupabase();
      if (freshToken) {
        config.headers = config.headers ?? {};
        config.headers.Authorization = `Bearer ${freshToken}`;
        return api.request(config);
      }

      if (useAuthStore.getState().session?.access_token) {
        useAuthStore.getState().logout();
        await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
        toast.error("Your session expired. Please sign in again.", { id: "session-expired" });
        return Promise.reject(error);
      }
    }

    const message = error.response?.data?.error ?? error.message ?? "Request failed";
    if (config?.showToast !== false) {
      toast.error(message, { id: message });
    }
    return Promise.reject(error);
  }
);

export interface Paginated<T> {
  nextCursor: number | null;
  total: number;
  [key: string]: T[] | number | null;
}

export const streamPost = async (
  path: string,
  body: unknown,
  onChunk: (text: string) => void,
  signal?: AbortSignal,
  onEvent?: (event: string, data: unknown) => void
) => {
  const sendRequest = (bearer?: string | null) =>
    fetch(`${api.defaults.baseURL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {})
      },
      body: JSON.stringify(body),
      signal
    });

  let token = await getCurrentAccessToken();
  let response = await sendRequest(token);

  if (response.status === 401) {
    const freshToken = await refreshSessionFromSupabase();
    if (freshToken) {
      token = freshToken;
      response = await sendRequest(token);
    }
  }

  if (!response.ok || !response.body) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? `Streaming request failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const event of events) {
      const eventName =
        event
          .split("\n")
          .find((part) => part.startsWith("event: "))
          ?.slice(7) ?? "message";
      const line = event.split("\n").find((part) => part.startsWith("data: "));
      if (!line) continue;
      const parsed = JSON.parse(line.slice(6)) as { text?: string };
      if (parsed.text) onChunk(parsed.text);
      onEvent?.(eventName, parsed);
    }
  }
};
