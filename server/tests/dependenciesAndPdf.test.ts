import fs from "fs";
import path from "path";
import express from "express";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";
import resumeRoutes from "../src/routes/resume";

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: "user-pdf-test",
      email: "pdf@example.com",
      accessToken: "tok",
      authMetadata: {},
      profile: { id: "user-pdf-test", email: "pdf@example.com", plan: "free" } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!
}));

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    storage: { from: () => ({ upload: async () => ({ error: null }) }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      insert: () => ({ select: () => ({ single: async () => ({ data: { id: "res-1" }, error: null }) }) })
    })
  }
}));

describe("runtime Node 22, dependencies, and PDF hardening", () => {
  it("targets Node 22 LTS across .node-version, render.yaml, and package.json engines", () => {
    const root = path.resolve(__dirname, "../..");
    const nodeVersion = fs.readFileSync(path.join(root, ".node-version"), "utf8").trim();
    expect(nodeVersion.startsWith("22.")).toBe(true);

    const renderYaml = fs.readFileSync(path.join(root, "render.yaml"), "utf8");
    const matches = renderYaml.match(/key:\s*NODE_VERSION[\s\S]*?value:\s*(\S+)/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(2);
    for (const m of matches) {
      expect(m).toMatch(/value:\s*22\./);
    }

    const serverPkg = JSON.parse(fs.readFileSync(path.join(root, "server/package.json"), "utf8"));
    const clientPkg = JSON.parse(fs.readFileSync(path.join(root, "client/package.json"), "utf8"));
    expect(serverPkg.engines?.node).toBe("22.x");
    expect(clientPkg.engines?.node).toBe("22.x");
    expect(serverPkg.dependencies?.pg).toBeUndefined();
    expect(serverPkg.dependencies?.["@types/pg"]).toBeUndefined();
    expect(serverPkg.dependencies?.["pdf-parse"]).toBeUndefined();
    expect(serverPkg.dependencies?.typescript).toBeUndefined();

    const sentryMajor = Number(String(serverPkg.dependencies?.["@sentry/node"] ?? "").replace(/^[^\d]*/, "").split(".")[0]);
    expect(sentryMajor).toBeGreaterThanOrEqual(11);
    const expressMajor = Number(String(serverPkg.dependencies?.express ?? "").replace(/^[^\d]*/, "").split(".")[0]);
    expect(expressMajor).toBeGreaterThanOrEqual(5);
  });

  it("rejects non-PDF bytes renamed to .pdf even with application/pdf mimetype", async () => {
    const app = express();
    app.use("/api/resume", resumeRoutes);
    app.use(errorHandler);
    const server = app.listen(0);
    const port = (server.address() as { port: number }).port;

    try {
      const form = new FormData();
      const fakePdf = new Blob(["<html><script>alert(1)</script></html>"], { type: "application/pdf" });
      form.append("resume", fakePdf, "evil.pdf");

      const res = await fetch(`http://127.0.0.1:${port}/api/resume/upload`, {
        method: "POST",
        body: form
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error?: string };
      expect(body.error).toMatch(/invalid pdf/i);

      const corruptForm = new FormData();
      corruptForm.append("aiConsent", "true");
      const corruptPdf = new Blob(["%PDF-1.4\nCORRUPT_ZIP_BOMB_PAYLOAD"], { type: "application/pdf" });
      corruptForm.append("resume", corruptPdf, "corrupt.pdf");
      const corruptRes = await fetch(`http://127.0.0.1:${port}/api/resume/upload`, {
        method: "POST",
        body: corruptForm
      });
      expect(corruptRes.status).toBe(400);
      const corruptBody = (await corruptRes.json()) as { error?: string };
      expect(corruptBody.error).toMatch(/invalid or unreadable pdf/i);
    } finally {
      server.close();
    }
  });
});
