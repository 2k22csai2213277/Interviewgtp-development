import express from "express";
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { ApiError, asyncHandler, errorHandler } from "../src/middleware/errorHandler";

describe("error handling & structured logging hardening", () => {
  it("contains zero console.* calls anywhere in server/src", () => {
    const srcRoot = path.resolve(__dirname, "../src");
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });

    for (const file of walk(srcRoot)) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `console.* found in ${file}`).not.toMatch(/\bconsole\.(log|warn|error|info|debug)\s*\(/);
    }
  });

  it("hides Supabase internals and details on 5xx responses and uses server-generated UUID requestId", async () => {
    const app = express();
    app.get(
      "/boom-raw",
      asyncHandler(async () => {
        throw Object.assign(new Error('duplicate key value violates unique constraint "secret_table_pkey"'), {
          code: "23505",
          details: "Key (user_id)=(secret) already exists."
        });
      })
    );
    app.get(
      "/boom-api",
      asyncHandler(async () => {
        throw new ApiError(500, "Failed SQL on profiles", { hint: "supabase internal detail" });
      })
    );
    app.get(
      "/unavailable-code",
      asyncHandler(async () => {
        throw new ApiError(503, "Code execution unavailable");
      })
    );
    app.get(
      "/unavailable-ai",
      asyncHandler(async () => {
        throw new ApiError(503, "AI evaluation service is temporarily unavailable. Please try again shortly.", {
          upstream: "503 high demand"
        });
      })
    );
    app.use(errorHandler);

    const server = app.listen(0);
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      const res1 = await fetch(`${baseUrl}/boom-raw`, {
        headers: { "x-request-id": "forged-client-id" }
      });
      expect(res1.status).toBe(500);
      const body1 = (await res1.json()) as Record<string, unknown>;
      expect(body1.error).toBe("Internal server error");
      expect(body1.details).toBeUndefined();
      expect(JSON.stringify(body1)).not.toContain("secret_table");
      expect(String(body1.requestId)).not.toBe("forged-client-id");
      expect(String(body1.requestId)).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );

      const res2 = await fetch(`${baseUrl}/boom-api`);
      expect(res2.status).toBe(500);
      const body2 = (await res2.json()) as Record<string, unknown>;
      expect(body2.error).toBe("Internal server error");
      expect(body2.details).toBeUndefined();
      expect(JSON.stringify(body2)).not.toContain("supabase internal");

      const res3 = await fetch(`${baseUrl}/unavailable-code`);
      expect(res3.status).toBe(503);
      const body3 = (await res3.json()) as Record<string, unknown>;
      expect(body3.error).toBe("Code execution unavailable");
      expect(body3.details).toBeUndefined();

      const res4 = await fetch(`${baseUrl}/unavailable-ai`);
      expect(res4.status).toBe(503);
      const body4 = (await res4.json()) as Record<string, unknown>;
      expect(body4.error).toBe("AI evaluation service is temporarily unavailable. Please try again shortly.");
      expect(body4.details).toBeUndefined();
      expect(JSON.stringify(body4)).not.toContain("high demand");
    } finally {
      server.close();
    }
  });
});
