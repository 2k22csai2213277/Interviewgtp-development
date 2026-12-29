import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        display: ["Plus Jakarta Sans", "Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"]
      },
      colors: {
        // Brand: Deep Ocean Teal (dark text uses blue-300/400 = #78D5DF; filled buttons use blue-600 = #0F6E7A)
        blue: {
          50: "#ECF8F9",
          100: "#D1EEF1",
          200: "#B6E0E5",
          300: "#78D5DF",
          400: "#78D5DF",
          500: "#127D8B",
          600: "#0F6E7A",
          700: "#0C5963",
          800: "#0A4A52",
          900: "#0D3A41",
          950: "#0D2B30"
        },
        // Neutrals: Warm Paper (light) & Warm Graphite (dark)
        slate: {
          50: "#F7F7F5",
          100: "#EFEFED",
          200: "#DFDFDA",
          300: "#C7C7BF",
          400: "#9AA39F",
          500: "#62625B",
          600: "#4B4B45",
          700: "#3A423F",
          800: "#272D2B",
          900: "#161918",
          950: "#0F1110"
        },
        // Success: Leaf Green (~142°), clearly separated from Deep Teal (~192°)
        emerald: {
          50: "#F0FDF4",
          100: "#DCFCE7",
          200: "#BBF7D0",
          300: "#86EFAC",
          400: "#4ADE80",
          500: "#22C55E",
          600: "#15803D",
          700: "#166534",
          800: "#14532D",
          900: "#0F3D23",
          950: "#0B2818"
        },
        primary: "#0F6E7A",
        appbg: "#F7F7F5",
        surface: "var(--bg-surface)",
        canvas: "var(--bg-canvas)",
        "surface-muted": "var(--bg-surface-muted)",
        "border-default": "var(--border-default)",
        "border-strong": "var(--border-strong)",
        ink: "var(--text-ink)",
        muted: "var(--text-muted)",
        subtle: "var(--text-subtle)",
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          soft: "var(--accent-soft)",
          text: "var(--accent-text)"
        },
        success: "#15803D",
        warning: "#D97706",
        danger: "#DC2626"
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)"
      }
    }
  },
  plugins: []
} satisfies Config;
