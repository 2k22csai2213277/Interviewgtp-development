import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../services/api";

export interface IntegrityEvent {
  type: string;
  label: string;
  createdAt: string;
}

export const useMockFocusEvents = (sessionId: string | null, active: boolean) => {
  const lastEventAt = useRef<Record<string, number>>({});
  const [events, setEvents] = useState<IntegrityEvent[]>([]);

  const resetEvents = useCallback(() => {
    setEvents([]);
    lastEventAt.current = {};
  }, []);

  const recordEvent = useCallback(
    (type: string, label: string) => {
      const now = Date.now();
      if (now - (lastEventAt.current[type] ?? 0) < 2500) return;
      lastEventAt.current[type] = now;
      const event = { type, label, createdAt: new Date().toISOString() };
      setEvents((current) => [...current, event].slice(-25));
      if (sessionId) {
        void api.post("/api/mock/integrity", { sessionId, ...event }).catch(() => undefined);
      }
    },
    [sessionId]
  );

  const enterFullscreen = useCallback(async () => {
    if (
      typeof document === "undefined" ||
      document.fullscreenElement ||
      !document.documentElement.requestFullscreen
    ) {
      return;
    }
    try {
      await Promise.race([
        document.documentElement.requestFullscreen(),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error("Fullscreen timeout")), 500)
        )
      ]);
    } catch {
      recordEvent("fullscreen_denied", "Fullscreen request was denied or unavailable");
    }
  }, [recordEvent]);

  const exitFullscreen = useCallback(async () => {
    if (typeof document === "undefined" || !document.fullscreenElement || !document.exitFullscreen) return;
    await Promise.race([
      document.exitFullscreen().catch(() => undefined),
      new Promise<void>((resolve) => window.setTimeout(resolve, 400))
    ]);
  }, []);

  useEffect(() => {
    if (!active) return undefined;

    const onVisibility = () => {
      if (document.hidden) recordEvent("tab_hidden", "Switched browser tabs or minimized the window");
    };
    const onBlur = () => recordEvent("window_blur", "Interview window lost focus");
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) recordEvent("fullscreen_exit", "Exited fullscreen mode");
    };

    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("blur", onBlur);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("blur", onBlur);
    };
  }, [active, recordEvent]);

  return { events, resetEvents, enterFullscreen, exitFullscreen };
};
