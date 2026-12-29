import * as Sentry from "@sentry/react";

let initialized = false;

export const initSentry = () => {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (initialized || !dsn) return;
  try {
    if (window.localStorage.getItem("interviewgpt-consent") === "essential") {
      return;
    }
  } catch {
    // Ignore storage access errors.
  }
  initialized = true;
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    tracesSampleRate: 0.1
  });
};
