import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { config } from "../src/config";
import { buildEvaluatorUserPrompt, evaluatorSystemPrompt } from "../src/prompts/evaluatorPrompt";
import { normalizeAndVerifyEvaluation, scoreLocally } from "../src/services/ai/evaluator";
import { executeOpenAiWithRetry } from "../src/services/ai/embeddings";
import { generateGeminiJson } from "../src/services/ai/gemini";
import type { QuestionRow } from "../src/types";
import { A1_MALFORMED_OUTPUT_CASES, GOLDEN_EVAL_CASES, type GoldenEvalCase } from "./goldenSet";

const RUBRIC = {
  criteria: [
    { name: "correctness", description: "Technical accuracy and completeness", max_points: 40 },
    { name: "depth", description: "Depth of reasoning and trade-off awareness", max_points: 25 },
    { name: "examples", description: "Specific examples, edge cases, or scenarios", max_points: 20 },
    { name: "clarity", description: "Structured, concise communication", max_points: 15 }
  ],
  total_points: 100
};

const toQuestionRow = (c: GoldenEvalCase): QuestionRow => ({
  id: c.id,
  category_id: null,
  title: c.questionTitle,
  body: null,
  expected_answer: c.expectedAnswer,
  rubric: RUBRIC,
  difficulty: "medium",
  tags: [c.questionType],
  company_tags: [],
  estimated_minutes: 5,
  avg_score: 0,
  attempt_count: 0,
  hint: null,
  model_answer_summary: c.expectedAnswer,
  embedding: null,
  is_premium: false,
  is_published: true,
  created_at: new Date().toISOString()
});

export interface MalformedCheckResult {
  id: string;
  description: string;
  outcome: string;
  passed: boolean;
}

export const runMalformedModelOutputChecks = (): MalformedCheckResult[] => {
  const results: MalformedCheckResult[] = [];
  for (const item of A1_MALFORMED_OUTPUT_CASES) {
    let outcome = "rejected";
    let passed = false;
    try {
      const normalized = normalizeAndVerifyEvaluation(item.payload, item.id, "malformed test", RUBRIC);
      outcome = `accepted:${normalized.score}`;
      passed = item.expectedOutcome === "accept" && normalized.score === item.expectedScore;
    } catch {
      outcome = "rejected";
      passed = item.expectedOutcome === "reject";
    }
    if (!passed) {
      throw new Error(`Malformed model output check "${item.id}" failed (outcome=${outcome}, expected=${item.expectedOutcome})`);
    }
    results.push({
      id: item.id,
      description: item.description,
      outcome,
      passed
    });
  }
  return results;
};

export const assertGoldenMetrics = (summary: {
  poorMean: number;
  okMean: number;
  excellentMean: number;
  maxSpread: number;
}) => {
  if (!(summary.excellentMean > summary.okMean && summary.okMean > summary.poorMean)) {
    throw new Error(
      `Golden set band ordering failed: expected excellent (${summary.excellentMean.toFixed(1)}) > ok (${summary.okMean.toFixed(1)}) > poor (${summary.poorMean.toFixed(1)})`
    );
  }
  if (summary.maxSpread > 10) {
    throw new Error(`Golden set variance check failed: maxSpread=${summary.maxSpread.toFixed(1)} exceeds 10 points`);
  }
};

const scoreOneLive = async (c: GoldenEvalCase): Promise<number> => {
  const prompt = buildEvaluatorUserPrompt({
    questionTitle: c.questionTitle,
    expectedAnswer: c.expectedAnswer,
    rubric: RUBRIC,
    userAnswer: c.userAnswer
  });

  if (config.geminiApiKey) {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const raw = await generateGeminiJson<unknown>({
          systemInstruction: evaluatorSystemPrompt,
          prompt,
          temperature: 0.1,
          maxOutputTokens: 1200,
          enableThinking: true
        });
        return normalizeAndVerifyEvaluation(raw, c.id, c.userAnswer, RUBRIC).score;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  if (config.openaiApiKey) {
    const res = await executeOpenAiWithRetry((client) =>
      client.chat.completions.create({
        model: config.openaiModel,
        temperature: 0.1,
        max_tokens: 800,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: evaluatorSystemPrompt },
          { role: "user", content: prompt }
        ]
      })
    );
    const content = res.choices[0]?.message.content ?? "{}";
    return normalizeAndVerifyEvaluation(JSON.parse(content), c.id, c.userAnswer, RUBRIC).score;
  }

  throw new Error("Configure GEMINI_API_KEY or OPENAI_API_KEY to run live evals (or pass --dry-run).");
};

const renderMarkdownReport = (report: {
  generatedAt: string;
  mode: string;
  provider: string;
  model: string;
  runsPerCase: number;
  bandMeans: { poor: number; ok: number; excellent: number };
  maxSpread: number;
  cases: Array<{
    id: string;
    questionType: string;
    band: string;
    scores: number[];
    average: number;
    spread: number;
    expectedRange: [number, number];
  }>;
  malformedCases: MalformedCheckResult[];
}) => {
  const lines = [
    "# Golden Evaluation Report",
    "",
    `- **Generated At**: ${report.generatedAt}`,
    `- **Mode**: ${report.mode} (${report.provider} / ${report.model})`,
    `- **Runs per Case**: ${report.runsPerCase}`,
    `- **Band Means**: poor=\`${report.bandMeans.poor.toFixed(2)}\`, ok=\`${report.bandMeans.ok.toFixed(2)}\`, excellent=\`${report.bandMeans.excellent.toFixed(2)}\``,
    `- **Max Spread (Variance across runs)**: \`${report.maxSpread.toFixed(2)}\` pts (limit <= 10.00)`,
    "",
    "## Malformed Model Output Regression (A1 Cases)",
    "",
    "| Case ID | Outcome | Passed |",
    "| --- | --- | --- |",
    ...report.malformedCases.map((m) => `| \`${m.id}\` | \`${m.outcome}\` | ${m.passed ? "PASS" : "FAIL"} |`),
    "",
    "## Golden Answer Cases",
    "",
    "| Case ID | Type | Band | Runs | Mean | Spread | Expected Range |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...report.cases.map(
      (c) =>
        `| \`${c.id}\` | ${c.questionType} | ${c.band} | ${c.scores.join(", ")} | ${c.average.toFixed(1)} | ${c.spread.toFixed(1)} | [${c.expectedRange[0]}, ${c.expectedRange[1]}] |`
    ),
    ""
  ];
  return lines.join("\n");
};

const main = async () => {
  const dryRun = process.argv.includes("--dry-run");
  if (dryRun) {
    process.env.NODE_ENV = "test";
  }
  const runs = dryRun ? 1 : 3;

  console.log(
    `Running ${GOLDEN_EVAL_CASES.length} golden evaluation cases (${runs} run(s) per case, mode=${dryRun ? "dry-run" : "live"})...`
  );

  const malformedCases = runMalformedModelOutputChecks();
  for (const m of malformedCases) {
    console.log(`[MALFORMED] ${m.id}: ${m.outcome} (PASS)`);
  }

  const byBand: Record<"poor" | "ok" | "excellent", number[]> = { poor: [], ok: [], excellent: [] };
  const variances: number[] = [];
  const caseResults: Array<{
    id: string;
    questionType: string;
    band: string;
    scores: number[];
    average: number;
    spread: number;
    expectedRange: [number, number];
  }> = [];

  for (const item of GOLDEN_EVAL_CASES) {
    const scores: number[] = [];
    for (let run = 0; run < runs; run += 1) {
      if (dryRun) {
        process.env.NODE_ENV = "test";
        scores.push(scoreLocally(toQuestionRow(item), item.userAnswer).score);
      } else {
        scores.push(await scoreOneLive(item));
      }
    }
    const avg = Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2));
    const spread = Number((Math.max(...scores) - Math.min(...scores)).toFixed(2));
    variances.push(spread);
    byBand[item.band].push(avg);
    caseResults.push({
      id: item.id,
      questionType: item.questionType,
      band: item.band,
      scores,
      average: avg,
      spread,
      expectedRange: item.expectedRange
    });
    console.log(`[${item.band.toUpperCase()}] ${item.id}: runs=[${scores.join(",")}] avg=${avg.toFixed(1)} spread=${spread.toFixed(1)}`);
  }

  const mean = (arr: number[]) => Number((arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length)).toFixed(2));
  const poorMean = mean(byBand.poor);
  const okMean = mean(byBand.ok);
  const excellentMean = mean(byBand.excellent);
  const maxSpread = Number(Math.max(...variances).toFixed(2));

  console.log(
    `\nSummary means: poor=${poorMean.toFixed(1)}, ok=${okMean.toFixed(1)}, excellent=${excellentMean.toFixed(1)}, maxSpread=${maxSpread.toFixed(1)}`
  );

  if (!dryRun) {
    assertGoldenMetrics({ poorMean, okMean, excellentMean, maxSpread });

    const resultsDir = path.resolve(__dirname, "results");
    fs.mkdirSync(resultsDir, { recursive: true });
    const reportPayload = {
      generatedAt: new Date().toISOString(),
      mode: "live",
      provider: config.geminiApiKey ? "gemini" : "openai",
      model: config.geminiApiKey ? config.geminiModel : config.openaiModel,
      runsPerCase: runs,
      bandMeans: { poor: poorMean, ok: okMean, excellent: excellentMean },
      maxSpread,
      malformedCases,
      cases: caseResults
    };
    fs.writeFileSync(path.join(resultsDir, "golden-eval-report.json"), `${JSON.stringify(reportPayload, null, 2)}\n`);
    fs.writeFileSync(path.join(resultsDir, "golden-eval-report.md"), renderMarkdownReport(reportPayload));
    console.log(`Saved golden eval reports to ${resultsDir}`);
  }
};

if (typeof require !== "undefined" && require.main === module && !process.env.VITEST) {
  void main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
