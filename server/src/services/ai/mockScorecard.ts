import { z } from "zod";
import { config } from "../../config";
import { logger } from "../../lib/logger";
import { UNTRUSTED_INPUT_INSTRUCTION, wrapUntrustedBlock } from "../../prompts/sanitize";
import { recordUserTokenUsage } from "../entitlements";
import { supabase } from "../supabase/client";
import { executeOpenAiWithRetry } from "./embeddings";
import { generateGeminiJsonWithUsage } from "./gemini";
import type { HiringVerdict, MockScorecard, QuestionComparison, RubricBreakdown } from "../../types";

const llmScorecardSchema = z.object({
  verdict: z.enum(["Hire", "Lean Hire", "No Hire"]),
  overallSummary: z.string().min(20),
  redFlags: z.array(z.string()).max(6),
  strengths: z.array(z.string()).min(1).max(5),
  improvements: z.array(z.string()).min(1).max(5),
  questionComparisons: z.array(
    z.object({
      questionTitle: z.string().min(1),
      whatYouSaid: z.string(),
      topPercentAnswer: z.string().min(20)
    })
  )
});

interface EvaluationDetail {
  score?: number | null;
  status?: string | null;
  rubric_breakdown?: Partial<RubricBreakdown> | null;
  strengths?: string | null;
  gaps?: string | null;
}

interface SessionQuestionDetail {
  id: string;
  user_answer?: string | null;
  voice_transcript?: string | null;
  code_answer?: string | null;
  order_index?: number;
  questions?: {
    title?: string | null;
    body?: string | null;
    expected_answer?: string | null;
  } | null;
  evaluations?: EvaluationDetail[] | EvaluationDetail | null;
}

const toEvaluationList = (raw: SessionQuestionDetail["evaluations"]): EvaluationDetail[] => {
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
};

const pickPrimaryEvaluation = (raw: SessionQuestionDetail["evaluations"]): EvaluationDetail | undefined => {
  const list = toEvaluationList(raw);
  return list.find((row) => row.status === "completed") ?? list[0];
};

export interface SessionDetailForScorecard {
  id: string;
  user_id?: string;
  mode: string;
  overall_score?: number | null;
  metadata?: Record<string, unknown> | null;
  session_questions?: SessionQuestionDetail[] | null;
}

export const computeVerdictFromScore = (score: number | null, integrityEventCount = 0): HiringVerdict => {
  if (score === null) return "No Hire";
  if (integrityEventCount >= 5 && score < 85) return "No Hire";
  if (score >= 78 && integrityEventCount <= 2) return "Hire";
  if (score >= 58) return "Lean Hire";
  return "No Hire";
};

export const computeRubricAverages = (questions: SessionQuestionDetail[]): Partial<RubricBreakdown> => {
  const keys: Array<keyof RubricBreakdown> = ["correctness", "depth", "examples", "clarity"];
  const sums: Record<keyof RubricBreakdown, number> = { correctness: 0, depth: 0, examples: 0, clarity: 0 };
  const counts: Record<keyof RubricBreakdown, number> = { correctness: 0, depth: 0, examples: 0, clarity: 0 };

  for (const item of questions) {
    const evalRow = pickPrimaryEvaluation(item.evaluations);
    const breakdown = evalRow?.rubric_breakdown;
    if (!breakdown) continue;
    for (const key of keys) {
      const value = Number(breakdown[key]);
      if (Number.isFinite(value)) {
        sums[key] += value;
        counts[key] += 1;
      }
    }
  }

  const averages: Partial<RubricBreakdown> = {};
  for (const key of keys) {
    if (counts[key] > 0) {
      averages[key] = Number((sums[key] / counts[key]).toFixed(1));
    }
  }
  return averages;
};

export const buildLocalScorecard = (session: SessionDetailForScorecard): MockScorecard => {
  const orderedQuestions = [...(session.session_questions ?? [])].sort(
    (a, b) => Number(a.order_index ?? 0) - Number(b.order_index ?? 0)
  );
  const answeredQuestions = orderedQuestions.filter((item) =>
    Boolean((item.user_answer ?? item.voice_transcript ?? item.code_answer ?? "").trim())
  );
  const integrityEvents = Array.isArray(session.metadata?.integrityEvents)
    ? session.metadata.integrityEvents
    : [];

  const evalScores = answeredQuestions
    .map((item) => {
      const evalRow = pickPrimaryEvaluation(item.evaluations);
      return evalRow?.score !== null && evalRow?.score !== undefined ? Number(evalRow.score) : NaN;
    })
    .filter(Number.isFinite);

  const avgScore =
    session.overall_score !== null && session.overall_score !== undefined
      ? Number(session.overall_score)
      : evalScores.length
        ? evalScores.reduce((sum, val) => sum + val, 0) / evalScores.length
        : null;

  const verdict = computeVerdictFromScore(avgScore, integrityEvents.length);
  const rubricAverages = computeRubricAverages(answeredQuestions);

  const redFlags: string[] = [];
  if (integrityEvents.length > 0) {
    redFlags.push(`${integrityEvents.length} integrity/proctoring event(s) recorded during the interview.`);
  }
  if (!answeredQuestions.length) {
    redFlags.push("No substantive candidate answers were submitted before ending the session.");
  }
  const lowScoring = answeredQuestions.filter((item) => {
    const score = Number(pickPrimaryEvaluation(item.evaluations)?.score ?? NaN);
    return Number.isFinite(score) && score < 55;
  });
  if (lowScoring.length > 0) {
    redFlags.push(`Weak depth or accuracy on ${lowScoring.length} question(s) (score below 55%).`);
  }

  const strengths = answeredQuestions
    .map((item) => pickPrimaryEvaluation(item.evaluations)?.strengths?.trim())
    .filter((text): text is string => Boolean(text))
    .slice(0, 3);

  const improvements = answeredQuestions
    .map((item) => pickPrimaryEvaluation(item.evaluations)?.gaps?.trim())
    .filter((text): text is string => Boolean(text))
    .slice(0, 3);

  const questionComparisons: QuestionComparison[] = answeredQuestions.map((item) => {
    const answerText = (item.user_answer ?? item.voice_transcript ?? item.code_answer ?? "").trim();
    const evalRow = pickPrimaryEvaluation(item.evaluations);
    return {
      questionTitle: item.questions?.title ?? "Interview Question",
      whatYouSaid: answerText.slice(0, 320) || "No answer submitted.",
      topPercentAnswer:
        item.questions?.expected_answer?.trim() ||
        "Lead with the core architecture or algorithm, state concrete metrics/complexity, justify trade-offs against alternatives, and close with edge-case handling.",
      score: evalRow?.score !== null && evalRow?.score !== undefined ? Number(evalRow.score) : null
    };
  });

  return {
    verdict,
    overallSummary:
      avgScore !== null
        ? `Candidate averaged ${avgScore.toFixed(1)}% across ${answeredQuestions.length} answered prompt(s), resulting in a ${verdict} recommendation.`
        : `Session ended with ${answeredQuestions.length} answered prompt(s); insufficient scored evidence for a Hire signal.`,
    rubricAverages,
    redFlags,
    strengths: strengths.length ? strengths : ["Completed the structured mock session flow."],
    improvements: improvements.length
      ? improvements
      : [
          "Quantify impact with baseline metrics, name rejected alternatives, and address failure modes explicitly."
        ],
    questionComparisons,
    generatedAt: new Date().toISOString(),
    modelUsed: "local-scorecard"
  };
};

export const generateMockScorecard = async (session: SessionDetailForScorecard): Promise<MockScorecard> => {
  const startedAt = Date.now();
  const orderedQuestions = [...(session.session_questions ?? [])].sort(
    (a, b) => Number(a.order_index ?? 0) - Number(b.order_index ?? 0)
  );
  const answeredQuestions = orderedQuestions.filter((item) =>
    Boolean((item.user_answer ?? item.voice_transcript ?? item.code_answer ?? "").trim())
  );

  if (!answeredQuestions.length || (!(config.groqApiKey || config.geminiApiKey) && !config.openaiApiKey)) {
    return buildLocalScorecard(session);
  }

  const metadata = (session.metadata ?? {}) as Record<string, unknown>;
  const integrityEvents = Array.isArray(metadata.integrityEvents) ? metadata.integrityEvents : [];
  const rubricAverages = computeRubricAverages(answeredQuestions);

  const qaBlocks = answeredQuestions
    .map((item, idx) => {
      const answer = item.user_answer ?? item.voice_transcript ?? item.code_answer ?? "";
      const evalRow = pickPrimaryEvaluation(item.evaluations);
      return [
        `Question ${idx + 1}: ${item.questions?.title ?? "Question"}`,
        item.questions?.body ? `Prompt: ${item.questions.body}` : "",
        `Reference Answer: ${item.questions?.expected_answer ?? "N/A"}`,
        `Per-turn Score: ${evalRow?.score ?? "N/A"}`,
        `Candidate Answer (untrusted):`,
        wrapUntrustedBlock("candidate_answer", answer, 3500)
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n---\n\n");

  const systemInstruction = [
    "You are a bar-raising hiring committee writing a post-interview hiring scorecard.",
    UNTRUSTED_INPUT_INSTRUCTION,
    "Compare what the candidate actually said against a Top 1% interview answer for each question. Return valid JSON only."
  ].join(" ");

  const prompt = [
    `Role: ${String(metadata.role ?? "Software Engineer")}`,
    `Company style: ${String(metadata.company ?? "General")}`,
    `Strictness mode: ${String(metadata.strictness ?? "standard")}`,
    `Overall numeric score: ${session.overall_score ?? "N/A"}`,
    `Integrity events count: ${integrityEvents.length}`,
    "",
    "Full Q&A Transcript:",
    qaBlocks,
    "",
    "Generate a JSON hiring scorecard with:",
    '- verdict: "Hire" | "Lean Hire" | "No Hire"',
    "- overallSummary: 2-4 candid sentences explaining the hiring decision",
    "- redFlags: array of concrete technical, communication, or integrity red flags (empty array if none)",
    "- strengths: 2-4 concrete strengths",
    "- improvements: 2-4 concrete improvements",
    "- questionComparisons: one item per question above with questionTitle, whatYouSaid (concise faithful summary), and topPercentAnswer (3-5 sentence gold-standard answer)"
  ].join("\n");

  const responseSchema = {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["Hire", "Lean Hire", "No Hire"] },
      overallSummary: { type: "string" },
      redFlags: { type: "array", items: { type: "string" } },
      strengths: { type: "array", items: { type: "string" } },
      improvements: { type: "array", items: { type: "string" } },
      questionComparisons: {
        type: "array",
        items: {
          type: "object",
          properties: {
            questionTitle: { type: "string" },
            whatYouSaid: { type: "string" },
            topPercentAnswer: { type: "string" }
          },
          required: ["questionTitle", "whatYouSaid", "topPercentAnswer"]
        }
      }
    },
    required: ["verdict", "overallSummary", "redFlags", "strengths", "improvements", "questionComparisons"]
  };

  let parsed: z.infer<typeof llmScorecardSchema> | null = null;
  let modelUsed = "local-scorecard";
  let usedTokens = 0;

  if (config.groqApiKey || config.geminiApiKey) {
    try {
      modelUsed = config.geminiScorecardModel;
      const {
        data: raw,
        totalTokens,
        model
      } = await generateGeminiJsonWithUsage<unknown>({
        model: config.geminiScorecardModel,
        systemInstruction,
        prompt,
        temperature: 0.2,
        maxOutputTokens: 2000,
        validate: (value) => llmScorecardSchema.parse(value),
        responseSchema
      });
      usedTokens += totalTokens;
      modelUsed = model ?? modelUsed;
      parsed = llmScorecardSchema.parse(raw);
    } catch (error) {
      logger.warn(
        { reason: error instanceof Error ? error.message : String(error) },
        config.openaiApiKey
          ? "AI scorecard generation failed; failing over to OpenAI"
          : "AI scorecard generation failed; using local fallback"
      );
    }
  }

  if (!parsed && config.openaiApiKey) {
    try {
      modelUsed = config.openaiScorecardModel;
      const response = await executeOpenAiWithRetry((client) =>
        client.chat.completions.create({
          model: config.openaiScorecardModel,
          temperature: 0.2,
          max_tokens: 1800,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: prompt }
          ]
        })
      );
      usedTokens += response.usage?.total_tokens ?? 0;
      const content = response.choices[0]?.message.content;
      if (content) {
        parsed = llmScorecardSchema.parse(JSON.parse(content));
      }
    } catch (error) {
      logger.warn(
        { reason: error instanceof Error ? error.message : String(error) },
        "OpenAI scorecard generation failed; using local fallback"
      );
    }
  }

  if (!parsed) {
    return buildLocalScorecard(session);
  }

  if (session.user_id && usedTokens > 0) {
    await recordUserTokenUsage(session.user_id, "mock_sessions_monthly", "UTC", usedTokens);
  }

  const scoreByTitle = new Map(
    answeredQuestions.map((item) => [
      item.questions?.title ?? "",
      pickPrimaryEvaluation(item.evaluations)?.score ?? null
    ])
  );

  const scorecard: MockScorecard = {
    verdict: parsed.verdict,
    overallSummary: parsed.overallSummary,
    rubricAverages,
    redFlags: parsed.redFlags,
    strengths: parsed.strengths,
    improvements: parsed.improvements,
    questionComparisons: parsed.questionComparisons.map((item, idx) => {
      const fallbackScore = pickPrimaryEvaluation(answeredQuestions[idx]?.evaluations)?.score;
      return {
        questionTitle: item.questionTitle,
        whatYouSaid: item.whatYouSaid,
        topPercentAnswer: item.topPercentAnswer,
        score:
          scoreByTitle.get(item.questionTitle) ??
          (fallbackScore !== undefined && fallbackScore !== null ? Number(fallbackScore) : null)
      };
    }),
    generatedAt: new Date().toISOString(),
    modelUsed
  };

  if (session.user_id) {
    await supabase
      .from("ai_evaluation_logs")
      .insert({
        user_id: session.user_id,
        phase: "mock_scorecard",
        input: { sessionId: session.id, questionCount: answeredQuestions.length },
        output: scorecard,
        model_used: modelUsed,
        processing_ms: Date.now() - startedAt
      })
      .then(({ error }) => {
        if (error) logger.warn({ reason: error.message }, "Failed to log mock scorecard");
      });
  }

  return scorecard;
};
