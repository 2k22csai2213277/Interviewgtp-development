import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

describe("Task 3.1 code splitting & self-hosted Monaco", () => {
  const clientRoot = path.resolve(__dirname, "../..");

  it("configures manualChunks in vite.config.ts for react, recharts, monaco, and framer-motion", () => {
    const viteCfg = fs.readFileSync(path.join(clientRoot, "vite.config.ts"), "utf8");
    expect(viteCfg).toMatch(/manualChunks/);
    expect(viteCfg).toMatch(/react/);
    expect(viteCfg).toMatch(/recharts/);
    expect(viteCfg).toMatch(/monaco/);
    expect(viteCfg).toMatch(/framer-motion/);
  });

  it("uses React.lazy and Suspense for route-level code splitting in App.tsx", () => {
    const appSrc = fs.readFileSync(path.join(clientRoot, "src/App.tsx"), "utf8");
    expect(appSrc).toMatch(/\blazy\(/);
    expect(appSrc).toMatch(/<Suspense/);
    expect(appSrc).not.toMatch(/^import Dashboard from/m);
    expect(appSrc).not.toMatch(/^import QuestionBank from/m);
    expect(appSrc).not.toMatch(/^import Analytics from/m);
  });

  it("self-hosts Monaco assets and lazy-loads Monaco only for code mode", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(clientRoot, "package.json"), "utf8"));
    expect(pkg.dependencies["monaco-editor"]).toBeTruthy();

    const answerEditor = fs.readFileSync(
      path.join(clientRoot, "src/components/session/AnswerEditor.tsx"),
      "utf8"
    );
    expect(answerEditor).not.toMatch(/from "@monaco-editor\/react"/);
    expect(answerEditor).toMatch(/lazy\(/);

    const monacoWrapper = path.join(clientRoot, "src/components/session/MonacoCodeEditor.tsx");
    expect(fs.existsSync(monacoWrapper)).toBe(true);
    const wrapperSrc = fs.readFileSync(monacoWrapper, "utf8");
    expect(wrapperSrc).toMatch(/loader\.config\(\s*\{\s*monaco\s*\}/);
    expect(wrapperSrc).not.toMatch(/cdn\.jsdelivr\.net|unpkg\.com|cdnjs/);
  });
});
