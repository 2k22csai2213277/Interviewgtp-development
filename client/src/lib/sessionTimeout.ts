export const SESSION_LAST_ACTIVE_KEY = "interviewgpt:last-active-at";
export const IDLE_SESSION_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour
export const LAST_ACTIVE_THROTTLE_MS = 60 * 1000; // 1 minute

export const getLastActiveAt = (): number | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_LAST_ACTIVE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
};

export const recordLastActive = (now = Date.now(), force = false): void => {
  if (typeof window === "undefined") return;
  try {
    if (!force) {
      const prev = getLastActiveAt();
      if (prev !== null && now - prev < LAST_ACTIVE_THROTTLE_MS) {
        return;
      }
    }
    window.localStorage.setItem(SESSION_LAST_ACTIVE_KEY, String(now));
  } catch {
    // Ignore storage quota/privacy-mode errors.
  }
};

export const clearLastActive = (): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_LAST_ACTIVE_KEY);
  } catch {
    // Ignore storage errors.
  }
};

export const isSessionTimedOut = (now = Date.now(), timeoutMs = IDLE_SESSION_TIMEOUT_MS): boolean => {
  const lastActiveAt = getLastActiveAt();
  if (lastActiveAt === null) return false;
  return now - lastActiveAt > timeoutMs;
};
