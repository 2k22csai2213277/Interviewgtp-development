import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "..", "..");

describe("Task 4.4: Dockerfiles and docker-compose local dev stack", () => {
  it("defines non-root multi-stage server Dockerfile and worker Dockerfile with HEALTHCHECK", () => {
    const apiDockerfilePath = path.join(repoRoot, "server/Dockerfile");
    const workerDockerfilePath = path.join(repoRoot, "server/Dockerfile.worker");
    const dockerignorePath = path.join(repoRoot, "server/.dockerignore");

    expect(fs.existsSync(apiDockerfilePath)).toBe(true);
    expect(fs.existsSync(workerDockerfilePath)).toBe(true);
    expect(fs.existsSync(dockerignorePath)).toBe(true);

    const apiDockerfile = fs.readFileSync(apiDockerfilePath, "utf8");
    const workerDockerfile = fs.readFileSync(workerDockerfilePath, "utf8");

    for (const df of [apiDockerfile, workerDockerfile]) {
      expect(df).toMatch(/FROM\s+node:22-alpine\s+AS\s+builder/i);
      expect(df).toMatch(/npm\s+ci\s+--omit=dev/i);
      expect(df).toMatch(/^USER\s+(?!root)\S+/m);
      expect(df).toMatch(/^HEALTHCHECK\s+/m);
    }

    expect(apiDockerfile).toContain("dist/index.js");
    expect(workerDockerfile).toContain("dist/worker.js");
  });

  it("defines docker-compose.yml with postgres (pgvector), redis, api, and worker services", () => {
    const composePath = path.join(repoRoot, "docker-compose.yml");
    expect(fs.existsSync(composePath)).toBe(true);

    const compose = fs.readFileSync(composePath, "utf8");
    expect(compose).toMatch(/pgvector\/pgvector:pg16/);
    expect(compose).toMatch(/redis:7-alpine/);
    expect(compose).toMatch(/^\s*api:/m);
    expect(compose).toMatch(/^\s*worker:/m);
    expect(compose).toMatch(/healthcheck:/i);
  });
});
