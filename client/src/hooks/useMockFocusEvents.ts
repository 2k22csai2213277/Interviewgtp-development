import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../services/api";

export interface IntegrityEvent {
  type: string;
  label: string;
  createdAt: string;
}

const getFullscreenElement = () =>
  typeof document === "undefined"
    ? null
    : document.fullscreenElement ||
      (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement ||
      null;

export const useMockFocusEvents = (sessionId: string | null, active: boolean) => {
  const lastEventAt = useRef<Record<string, number>>({});
  const exitingProgrammaticallyRef = useRef(false);
  const [events, setEvents] = useState<IntegrityEvent[]>([]);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => Boolean(getFullscreenElement()));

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
    if (typeof document === "undefined" || getFullscreenElement()) {
      setIsFullscreen(Boolean(getFullscreenElement()));
      return true;
    }
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const req = el.requestFullscreen
      ? () => el.requestFullscreen({ navigationUI: "hide" }).catch(() => el.requestFullscreen())
      : el.webkitRequestFullscreen
        ? () => Promise.resolve(el.webkitRequestFullscreen?.())
        : null;
    if (!req) {
      recordEvent("fullscreen_denied", "Fullscreen request was denied or unavailable");
      return false;
    }
    try {
      await Promise.race([req(), new Promise<void>((resolve) => window.setTimeout(resolve, 2500))]);
      const entered = Boolean(getFullscreenElement());
      setIsFullscreen(entered);
      return entered;
    } catch {
      setIsFullscreen(false);
      recordEvent("fullscreen_denied", "Fullscreen request was denied or unavailable");
      return false;
    }
  }, [recordEvent]);

  const exitFullscreen = useCallback(async () => {
    if (typeof document === "undefined" || !getFullscreenElement()) {
      setIsFullscreen(false);
      return;
    }
    exitingProgrammaticallyRef.current = true;
    try {
      await Promise.race([
        document.exitFullscreen?.().catch(() => undefined),
        new Promise<void>((resolve) => window.setTimeout(resolve, 500))
      ]);
    } finally {
      setIsFullscreen(Boolean(getFullscreenElement()));
      window.setTimeout(() => {
        exitingProgrammaticallyRef.current = false;
      }, 250);
    }
  }, []);

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(getFullscreenElement()));
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    const onVisibility = () => {
      if (document.hidden) recordEvent("tab_hidden", "Switched browser tabs or minimized the window");
    };
    const onBlur = () => recordEvent("window_blur", "Interview window lost focus");
    const onFullscreenChange = () => {
      const nowFull = Boolean(getFullscreenElement());
      setIsFullscreen(nowFull);
      if (!nowFull && !exitingProgrammaticallyRef.current) {
        recordEvent("fullscreen_exit", "Exited fullscreen mode");
      }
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

  return { events, isFullscreen, resetEvents, enterFullscreen, exitFullscreen };
};
