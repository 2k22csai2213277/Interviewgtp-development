import { create } from "zustand";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "interviewgpt-theme";

const readStoredTheme = (): ThemePreference => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    // Ignore storage access errors.
  }
  return "system";
};

const getSystemTheme = (): ResolvedTheme =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";

const resolveTheme = (preference: ThemePreference): ResolvedTheme =>
  preference === "system" ? getSystemTheme() : preference;

const applyThemeToDom = (resolved: ResolvedTheme) => {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", resolved === "dark");
  document.documentElement.style.colorScheme = resolved;
};

interface ThemeStore {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
  syncSystemTheme: () => void;
}

const initialTheme = typeof window !== "undefined" ? readStoredTheme() : "system";
const initialResolved = typeof window !== "undefined" ? resolveTheme(initialTheme) : "light";
applyThemeToDom(initialResolved);

export const useThemeStore = create<ThemeStore>((set, get) => ({
  theme: initialTheme,
  resolvedTheme: initialResolved,
  setTheme: (theme) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors.
    }
    const resolved = resolveTheme(theme);
    applyThemeToDom(resolved);
    set({ theme, resolvedTheme: resolved });
  },
  syncSystemTheme: () => {
    const { theme } = get();
    if (theme !== "system") return;
    const resolved = resolveTheme("system");
    applyThemeToDom(resolved);
    set({ resolvedTheme: resolved });
  }
}));
