import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { assertNoLegalPlaceholders, resolveStrictLegalConfig } from "./src/config/legalGuard";

const KNOWN_PROD_SUPABASE_REF = "khxolzqbchsynbnkefde";

const extractHostname = (rawUrl: string): string => {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return "";
  }
};

const stagingSafetyGuardPlugin = (command: string, mode: string): Plugin => ({
  name: "staging-supabase-safety-guard",
  configResolved() {
    if (mode !== "staging") return;
    const fileEnv = loadEnv(mode, process.cwd(), "VITE_");
    const merged = { ...fileEnv, ...process.env } as Record<string, string | undefined>;
    const stagingUrl = (merged.VITE_SUPABASE_URL ?? "").trim();
    const stagingHost = extractHostname(stagingUrl);
    const prodHost = merged.PROD_SUPABASE_URL ? extractHostname(merged.PROD_SUPABASE_URL) : "";

    if (
      stagingUrl.toLowerCase().includes(KNOWN_PROD_SUPABASE_REF) ||
      (prodHost && stagingHost === prodHost)
    ) {
      throw new Error(
        "Refusing to run staging client: VITE_SUPABASE_URL points to the production Supabase project."
      );
    }

    if (command === "build" && (!stagingUrl || stagingUrl.includes("your-staging-project-ref"))) {
      throw new Error(
        "Refusing to build staging client: VITE_SUPABASE_URL is missing or still a placeholder in client/.env.staging."
      );
    }
  }
});

const legalPlaceholderGuardPlugin = (command: string, mode: string): Plugin => ({
  name: "legal-placeholder-guard",
  buildStart() {
    if (command === "build" && mode === "production") {
      const fileEnv = loadEnv(mode, process.cwd(), "VITE_");
      const merged = { ...fileEnv, ...process.env } as Record<string, string | undefined>;
      assertNoLegalPlaceholders(resolveStrictLegalConfig(merged));
    }
  }
});

export default defineConfig(({ command, mode }) => ({
  plugins: [
    react(),
    stagingSafetyGuardPlugin(command, mode),
    legalPlaceholderGuardPlugin(command, mode)
  ],
  server: {
    port: 5173
  },
  preview: {
    port: 4173
  },
  build: {
    sourcemap: process.env.VITE_SOURCEMAPS === "true" ? "hidden" : false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          recharts: ["recharts"],
          monaco: ["monaco-editor/editor/editor.api", "@monaco-editor/react"],
          "framer-motion": ["framer-motion"]
        }
      }
    }
  }
}));
