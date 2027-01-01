const POST_AUTH_REDIRECT_KEY = "interviewgpt:post-auth-redirect";

/**
 * Accepts only safe same-origin relative paths (prevents open-redirect attacks).
 */
export const sanitizeInternalRedirect = (raw: string | null | undefined, fallback = "/dashboard"): string => {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return fallback;
  if (trimmed.includes("\\") || /[\r\n\t]/.test(trimmed)) return fallback;
  // Never bounce back into login/signup/callback loops.
  if (/^\/(login|signup|auth\/callback)(\/|\?|#|$)/.test(trimmed)) return fallback;
  return trimmed;
};

export const savePostAuthRedirect = (path: string): void => {
  if (typeof window === "undefined") return;
  const safe = sanitizeInternalRedirect(path, "");
  if (!safe) return;
  try {
    window.sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, safe);
  } catch {
    // Ignore storage errors (e.g. restricted privacy modes).
  }
};

export const consumePostAuthRedirect = (fallback = "/dashboard"): string => {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.sessionStorage.getItem(POST_AUTH_REDIRECT_KEY);
    window.sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
    return sanitizeInternalRedirect(raw, fallback);
  } catch {
    return fallback;
  }
};
