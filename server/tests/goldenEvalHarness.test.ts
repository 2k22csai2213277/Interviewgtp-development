import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { A1_MALFORMED_OUTPUT_CASES, GOLDEN_EVAL_CASES } from "../evals/goldenSet";
import { assertGoldenMetrics, runMalformedModelOutputChecks } from "../evals/runEval";

describe("C2 golden evaluation harness & malformed output regression", () => {
  it("exposes 20+ golden cases and validates all 4 A1 malformed-model-output cases", () => {
    expect(GOLDEN_EVAL_CASES.length).toBeGreaterThanOrEqual(20);
    expect(A1_MALFORMED_OUTPUT_CASES).toHaveLength(4);

    const results = runMalformedModelOutputChecks();
    expect(results).toHaveLength(4);
    expect(results.map((r) => r.outcome)).toEqual(["rejected", "accepted:45", "rejected", "rejected"]);
  });

  it("fails evaluation summary when band ordering poor < ok < excellent is violated or max variance > 10", () => {
    expect(() =>
      assertGoldenMetrics({
        poorMean: 20,
        okMean: 62,
        excellentMean: 90,
        maxSpread: 8
      })
    ).not.toThrow();

    expect(() =>
      assertGoldenMetrics({
        poorMean: 70,
        okMean: 62,
        excellentMean: 90,
        maxSpread: 5
      })
    ).toThrow(/ordering/i);

    expect(() =>
      assertGoldenMetrics({
        poorMean: 15,
        okMean: 60,
        excellentMean: 92,
        maxSpread: 11
      })
    ).toThrow(/variance/i);
  });

  it("commits live 3-run Gemini golden eval report under server/evals/results/", () => {
    const mdPath = path.resolve(__dirname, "../evals/results/golden-eval-report.md");
    const jsonPath = path.resolve(__dirname, "../evals/results/golden-eval-report.json");
    expect(fs.existsSync(mdPath), "Missing server/evals/results/golden-eval-report.md").toBe(true);
    expect(fs.existsSync(jsonPath), "Missing server/evals/results/golden-eval-report.json").toBe(true);

    const report = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as {
      mode: string;
      runsPerCase: number;
      bandMeans: { poor: number; ok: number; excellent: number };
      maxSpread: number;
      malformedCases: Array<{ id: string; outcome: string }>;
    };
    expect(report.mode).toBe("live");
    expect(report.runsPerCase).toBe(3);
    expect(report.bandMeans.excellent).toBeGreaterThan(report.bandMeans.ok);
    expect(report.bandMeans.ok).toBeGreaterThan(report.bandMeans.poor);
    expect(report.maxSpread).toBeLessThanOrEqual(10);
    expect(report.malformedCases).toHaveLength(4);
  });
});
