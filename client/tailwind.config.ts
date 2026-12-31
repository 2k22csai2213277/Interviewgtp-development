import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"DM Sans"', "system-ui", "-apple-system", "sans-serif"],
        display: ['"DM Sans"', "system-ui", "-apple-system", "sans-serif"],
        serif: ['"Newsreader"', "Georgia", "serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"]
      },
      colors: {
        // SUMMIT Cobalt Scale (primary action = #3158EB, hover = #2244CE, dark link = #ABC2FF)
        blue: {
          50: "#EEF3FF",
          100: "#DCE5FE",
          200: "#BFD0FC",
          300: "#ABC2FF",
          400: "#8EAFFF",
          500: "#4F72F0",
          600: "#3158EB",
          700: "#2244CE",
          800: "#1B38AD",
          900: "#1C3265",
          950: "#112042"
        },
        // SUMMIT Deep Navy & Misty Slate Scale
        slate: {
          50: "#F6F8FC",
          100: "#EFF3F9",
          200: "#DFE5F0",
          300: "#B2BFD7",
          400: "#A1B1CE",
          500: "#5F6D85",
          600: "#465570",
          700: "#2A3A57",
          800: "#1D2C48",
          900: "#142039",
          950: "#0B1428"
        },
        // Success semantic green aligned with Summit
        emerald: {
          50: "#ECFDF5",
          100: "#D1FAE5",
          200: "#A7F3D0",
          300: "#6DE2B3",
          400: "#34D399",
          500: "#10B981",
          600: "#107453",
          700: "#0D6145",
          800: "#0A4E37",
          900: "#083D2C",
          950: "#05261C"
        },
        lilac: {
          DEFAULT: "var(--lilac)",
          400: "#AA6CFF",
          500: "#9974EF"
        },
        primary: "#3158EB",
        appbg: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        canvas: "var(--bg-canvas)",
        "surface-muted": "var(--bg-surface-muted)",
        "border-default": "var(--border-default)",
        "border-strong": "var(--border-strong)",
        ink: "var(--text-ink)",
        muted: "var(--text-muted)",
        subtle: "var(--text-subtle)",
        secondary: "var(--secondary)",
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          soft: "var(--accent-soft)",
          text: "var(--accent-text)"
        },
        success: "var(--success)",
        warning: "var(--warning)",
        danger: "var(--danger)"
      },
      borderRadius: {
        sm: "4px",
        md: "8px",
        lg: "11px",
        xl: "17px",
        preview: "26px"
      },
      boxShadow: {
        card: "0 2px 5px #19356D06, 0 1px 2px #19356D04",
        elevated: "0 16px 48px #19356D16, 0 2px 8px #19356D09",
        "hero-preview":
          "0 23px 52px #14398023, 0 4px 13px #17376E0C, 0 0 0 6px #FFFFFF70, 0 0 0 7px #B2C7EC55"
      },
      transitionTimingFunction: {
        summit: "cubic-bezier(0.22, 1, 0.36, 1)"
      }
    }
  },
  plugins: []
} satisfies Config;
