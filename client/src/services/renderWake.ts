// A single wake-up per cold start, shared by concurrent dashboard requests.
// The health probe carries no credentials and never replays a write.
let pending: Promise<boolean> | undefined;

export function wakeRender(baseURL: string): Promise<boolean> {
  if (!/^https:\/\/[a-z0-9-]+\.onrender\.com\/?$/i.test(baseURL)) return Promise.resolve(false);
  if (!pending) {
    pending = probe(new URL("/health", baseURL).href).finally(() => {
      pending = undefined;
    });
  }
  return pending;
}

async function probe(url: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    for (const delay of [0, 2000, 4000, 8000, 12000, 15000, 15000, 15000, 15000]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (controller.signal.aborted || navigator.onLine === false) return false;
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          credentials: "omit",
          cache: "no-store"
        });
        if (response.ok && (await response.json()).ok === true) return true;
        if (response.status >= 400 && response.status < 500) return false;
      } catch {
        // During startup Render may serve HTML, or a gateway error without CORS headers.
      }
      if (controller.signal.aborted) return false;
    }
    return false;
  } finally {
    clearTimeout(timer);
  }
}
