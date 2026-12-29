import express from "express";
import fs from "fs";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";
import codeRoutes from "../src/routes/code";
import {
  DisabledExecutor,
  Judge0Executor,
  PistonExecutor,
  createCodeExecutor,
  createConcurrencyLimiter,
  executeCode,
  setCodeExecutorForTests
} from "../src/services/codeRunner";

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next()
}));

const startTestApp = async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/code", codeRoutes);
  app.use(errorHandler);
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

describe("sandboxed codeRunner security & executor contract", () => {
  afterEach(() => {
    setCodeExecutorForTests(null);
  });

  it("contains zero child_process imports or spawn usage anywhere in server/src", () => {
    const srcRoot = path.resolve(__dirname, "../src");
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });

    for (const file of walk(srcRoot)) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `child_process reference found in ${file}`).not.toMatch(/from\s+["']child_process["']/);
      expect(content, `spawn usage found in ${file}`).not.toMatch(/\bspawn(Sync)?\s*\(/);
    }
  });

  it("DisabledExecutor marks all languages unavailable and rejects execution with 503", async () => {
    const executor = new DisabledExecutor();
    const langs = await executor.getLanguages();
    expect(langs.every((l) => l.available === false)).toBe(true);
    await expect(executor.execute({ language: "javascript", code: "console.log(1)" })).rejects.toMatchObject({
      statusCode: 503,
      message: "Code execution unavailable"
    });
  });

  it("route /api/code/run returns 503 when CODE_EXEC_PROVIDER is disabled and reports disabled languages", async () => {
    setCodeExecutorForTests(new DisabledExecutor());
    const { server, baseUrl } = await startTestApp();
    try {
      const langRes = await fetch(`${baseUrl}/api/code/languages`);
      expect(langRes.status).toBe(200);
      const langJson = (await langRes.json()) as { languages: Array<{ available: boolean }> };
      expect(langJson.languages.every((item) => item.available === false)).toBe(true);

      const runRes = await fetch(`${baseUrl}/api/code/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: "python", code: "print(1)" })
      });
      expect(runRes.status).toBe(503);
    } finally {
      server.close();
    }
  });

  it("rejects oversized code and stdin before touching executor", async () => {
    const spyExecute = vi.fn();
    setCodeExecutorForTests({
      provider: "judge0",
      getLanguages: async () => [],
      execute: spyExecute
    });

    await expect(executeCode({ language: "javascript", code: "x".repeat(32_001) })).rejects.toMatchObject({
      statusCode: 400
    });
    await expect(
      executeCode({ language: "javascript", code: "console.log(1)", stdin: "y".repeat(8_001) })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(spyExecute).not.toHaveBeenCalled();

    const { server, baseUrl } = await startTestApp();
    try {
      const res = await fetch(`${baseUrl}/api/code/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: "javascript", code: "x".repeat(32_001) })
      });
      expect(res.status).toBe(400);
    } finally {
      server.close();
    }
  });

  it("Judge0Executor queries remote language catalog and bounds output from mocked HTTP sandbox", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/languages")) {
        return new Response(
          JSON.stringify([
            { id: 93, name: "JavaScript (Node.js 18.15.0)" },
            { id: 71, name: "Python (3.8.1)" }
          ]),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          stdout: "A".repeat(20_000),
          stderr: "",
          status: { id: 3, description: "Accepted" },
          exit_code: 0,
          time: "0.042"
        }),
        { status: 200 }
      );
    });

    const executor = new Judge0Executor({
      baseUrl: "https://sandbox.example.internal",
      apiKey: "test-key",
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const langs = await executor.getLanguages();
    expect(langs.find((l) => l.id === "javascript")?.available).toBe(true);
    expect(langs.find((l) => l.id === "python")?.available).toBe(true);
    expect(langs.find((l) => l.id === "rust")).toBeUndefined();
    expect(langs.find((l) => l.id === "cpp")?.available).toBe(false);

    const res = await executor.execute({ language: "javascript", code: "console.log(1)" });
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain("[output truncated]");
    expect(res.stdout.length).toBeLessThan(17_000);
  });

  it("PistonExecutor resolves runtimes dynamically and executes mocked requests", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/api/v2/runtimes")) {
        return new Response(JSON.stringify([{ language: "python", version: "3.10.0", aliases: ["py"] }]), {
          status: 200
        });
      }
      return new Response(JSON.stringify({ run: { stdout: "ok\n", stderr: "", code: 0 } }), { status: 200 });
    });

    const executor = new PistonExecutor({
      baseUrl: "https://piston.example.internal",
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    const langs = await executor.getLanguages();
    expect(langs.find((l) => l.id === "python")?.available).toBe(true);
    expect(langs.find((l) => l.id === "go")?.available).toBe(false);

    const res = await executor.execute({ language: "python", code: "print('ok')" });
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toBe("ok\n");
  });

  it("PistonExecutor distinguishes OL output-limit kills from TO timeouts and surfaces run.message", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/api/v2/runtimes")) {
        return new Response(JSON.stringify([{ language: "javascript", version: "20.11.1", aliases: ["js"] }]), {
          status: 200
        });
      }
      return new Response(
        JSON.stringify({
          run: {
            stdout: "",
            stderr: "Sandbox keeper received fatal signal 6\n",
            code: null,
            signal: "SIGKILL",
            status: "OL",
            message: "stdout length exceeded"
          }
        }),
        { status: 200 }
      );
    });

    const executor = new PistonExecutor({
      baseUrl: "https://piston.example.internal",
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    const res = await executor.execute({ language: "javascript", code: "console.log('a'.repeat(50000))" });
    expect(res.timedOut).toBe(false);
    expect(res.stderr).toContain("stdout length exceeded");
  });

  it("createCodeExecutor defaults to disabled in production without CODE_EXEC_URL and enforces concurrency limit", async () => {
    const prodDefault = createCodeExecutor({ NODE_ENV: "production" });
    expect(prodDefault.provider).toBe("disabled");

    const limit = createConcurrencyLimiter(2, 10);
    let active = 0;
    let maxSeen = 0;
    await Promise.all(
      Array.from({ length: 6 }, () =>
        limit(async () => {
          active += 1;
          maxSeen = Math.max(maxSeen, active);
          await new Promise((r) => setTimeout(r, 15));
          active -= 1;
        })
      )
    );
    expect(maxSeen).toBe(2);
  });
});
