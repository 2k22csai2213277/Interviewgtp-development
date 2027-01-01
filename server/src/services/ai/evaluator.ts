import { createHash } from "crypto";
import { z } from "zod";
import { cache } from "../redis/cache";
import { supabase } from "../supabase/client";
import { buildEvaluatorUserPrompt, evaluatorSystemPrompt } from "../../prompts/evaluatorPrompt";
import { ApiError } from "../../middleware/errorHandler";
import { logger } from "../../lib/logger";
import {
  findCompletedEvaluationForSessionQuestion,
  findOwnedSessionQuestionForEvaluation
} from "../../repositories/evaluationRepository";
import type { QuestionRow, SessionQuestionRow } from "../../types";
import { cosineSimilarity, executeOpenAiWithRetry, generateEmbedding, parseVector } from "./embeddings";
import { offTopicFeedback } from "./feedbackGen";
import { config } from "../../config";
import { generateGeminiJsonWithUsage } from "./gemini";
import { recordAiCall } from "../../lib/metrics";
import { recordUserTokenUsage } from "../entitlements";
import { formatDateInTimeZone, normalizeTimeZone, previousCalendarDate } from "../../lib/timezone";

export { formatDateInTimeZone, normalizeTimeZone };

const llmEvaluationSchema = z.object({
  score: z.number().min(0).max(100),
  rubric_breakdown: z.object({
    correctness: z.number().min(0).max(100),
    depth: z.number().min(0).max(100),
    examples: z.number().min(0).max(100),
    clarity: z.number().min(0).max(100)
  }),
  strengths: z.string().min(1),
  gaps: z.string().min(1),
  suggestions: z.array(z.string().min(1)).min(1).max(6),
  model_answer_hint: z.string().min(1)
});

type LlmEvaluation = z.infer<typeof llmEvaluationSchema>;

type SessionQuestionWithQuestion = SessionQuestionRow & {
  questions: QuestionRow | null;
  sessions: { user_id: string } | null;
};

export const SEMANTIC_OFF_TOPIC_THRESHOLD = 0.15;

const aiProvider = () => {
  if (config.groqApiKey) return "groq";
  if (config.geminiApiKey) return "gemini";
  if (config.openaiApiKey) return "openai";
  return "local-test-stub";
};

const modelUsed = () => {
  const provider = aiProvider();
  if (provider === "groq") return "openai/gpt-oss-120b";
  if (provider === "gemini") return config.geminiModel;
  if (provider === "openai") return config.openaiModel;
  return "local-test-stub";
};

const RUBRIC_KEYS = ["correctness", "depth", "examples", "clarity"] as const;
type RubricCriterionKey = (typeof RUBRIC_KEYS)[number];

const DEFAULT_CRITERION_MAX: Record<RubricCriterionKey, number> = {
  correctness: 40,
  depth: 25,
  examples: 20,
  clarity: 15
};
const CRITERION_TOLERANCE = 0.01;

const resolveRubricBounds = (
  rubric?: unknown
): { criteria: Record<RubricCriterionKey, number>; totalPoints: number } => {
  const fallback = { criteria: { ...DEFAULT_CRITERION_MAX }, totalPoints: 100 };
  if (!rubric || typeof rubric !== "object") return fallback;

  const raw = rubric as { criteria?: unknown; total_points?: unknown };
  if (!Array.isArray(raw.criteria) || raw.criteria.length === 0) return fallback;

  const resolved: Partial<Record<RubricCriterionKey, number>> = {};
  for (const item of raw.criteria) {
    if (!item || typeof item !== "object") return fallback;
    const entry = item as { name?: unknown; max_points?: unknown };
    const name = typeof entry.name === "string" ? entry.name.trim().toLowerCase() : "";
    const maxPoints = Number(entry.max_points);
    if (RUBRIC_KEYS.includes(name as RubricCriterionKey)) {
      if (!Number.isFinite(maxPoints) || maxPoints <= 0 || maxPoints > 100) {
        return fallback;
      }
      resolved[name as RubricCriterionKey] = maxPoints;
    }
  }

  if (RUBRIC_KEYS.some((key) => resolved[key] === undefined)) {
    return fallback;
  }

  const criteria = resolved as Record<RubricCriterionKey, number>;
  const criteriaSum = Number(
    (criteria.correctness + criteria.depth + criteria.examples + criteria.clarity).toFixed(2)
  );
  if (criteriaSum <= 0 || criteriaSum > 100 + CRITERION_TOLERANCE) {
    return fallback;
  }

  const rawTotal = Number(raw.total_points);
  const totalPoints =
    Number.isFinite(rawTotal) && rawTotal > 0 && rawTotal <= 100 + CRITERION_TOLERANCE
      ? rawTotal
      : criteriaSum;

  return { criteria, totalPoints };
};

export const normalizeAndVerifyEvaluation = (
  raw: unknown,
  questionId: string,
  _userAnswer?: string,
  rubric?: unknown
): LlmEvaluation => {
  const parsed = llmEvaluationSchema.parse(raw);
  const bounds = resolveRubricBounds(rubric);
  const { correctness, depth, examples, clarity } = parsed.rubric_breakdown;

  for (const key of RUBRIC_KEYS) {
    const value = parsed.rubric_breakdown[key];
    const max = bounds.criteria[key];
    if (!Number.isFinite(value) || value < 0 || value > max + CRITERION_TOLERANCE) {
      throw new Error(
        `Invalid evaluation breakdown for question ${questionId}: "${key}" (${value}) exceeds max (${max})`
      );
    }
  }

  const rawSum = correctness + depth + examples + clarity;
  if (rawSum > bounds.totalPoints + CRITERION_TOLERANCE) {
    throw new Error(
      `Invalid evaluation breakdown for question ${questionId}: sum (${rawSum}) exceeds total_points (${bounds.totalPoints})`
    );
  }

  const validatedBreakdown = {
    correctness: Number(correctness.toFixed(2)),
    depth: Number(depth.toFixed(2)),
    examples: Number(examples.toFixed(2)),
    clarity: Number(clarity.toFixed(2))
  };
  const recomputed = Math.max(
    0,
    Math.min(
      100,
      Number(
        (
          validatedBreakdown.correctness +
          validatedBreakdown.depth +
          validatedBreakdown.examples +
          validatedBreakdown.clarity
        ).toFixed(2)
      )
    )
  );

  if (Math.abs(parsed.score - recomputed) > 0.5) {
    logger.warn(
      { questionId, reportedScore: parsed.score, recomputedScore: recomputed },
      "LLM evaluation score diverged from rubric breakdown sum; using recomputed sum"
    );
  }

  return {
    ...parsed,
    rubric_breakdown: validatedBreakdown,
    suggestions: parsed.suggestions.slice(0, 3),
    score: recomputed
  };
};

const logAiEvent = async (input: {
  userId: string;
  sessionQuestionId: string;
  questionId?: string | null;
  phase: string;
  payload: unknown;
  output?: unknown;
  error?: unknown;
  modelUsed?: string;
  processingMs?: number;
}) => {
  const { error } = await supabase.from("ai_evaluation_logs").insert({
    user_id: input.userId,
    session_question_id: input.sessionQuestionId,
    question_id: input.questionId,
    phase: input.phase,
    input: input.payload,
    output: input.output ?? null,
    error: input.error instanceof Error ? input.error.message : input.error ? String(input.error) : null,
    model_used: input.modelUsed,
    processing_ms: input.processingMs
  });
  if (error) {
    logger.warn({ reason: error.message }, "Failed to write AI evaluation log");
  }
};

const saveEvaluation = async (input: {
  sessionQuestionId: string;
  userId: string;
  questionId: string;
  evaluation: {
    score: number | null;
    status: "completed" | "failed";
    rubric_breakdown: unknown;
    strengths: string;
    gaps: string;
    suggestions: string[];
    model_answer_hint?: string | null;
    semantic_similarity?: number | null;
    error_message?: string | null;
  };
  processingMs: number;
  modelUsed?: string;
}) => {
  const { data, error } = await supabase
    .from("evaluations")
    .upsert(
      {
        session_question_id: input.sessionQuestionId,
        user_id: input.userId,
        question_id: input.questionId,
        score: input.evaluation.score,
        status: input.evaluation.status,
        rubric_breakdown: input.evaluation.rubric_breakdown,
        strengths: input.evaluation.strengths,
        gaps: input.evaluation.gaps,
        suggestions: input.evaluation.suggestions,
        model_answer_hint: input.evaluation.model_answer_hint ?? null,
        semantic_similarity: input.evaluation.semantic_similarity ?? null,
        model_used: input.modelUsed ?? modelUsed(),
        processing_ms: input.processingMs,
        error_message: input.evaluation.error_message ?? null
      },
      { onConflict: "session_question_id" }
    )
    .select("*")
    .single();

  if (error || !data) {
    throw new ApiError(500, "Failed to save evaluation", error);
  }

  return data;
};

export const scoreLocally = (question: QuestionRow, userAnswer: string): LlmEvaluation => {
  if (config.nodeEnv !== "test" && process.env.NODE_ENV !== "test") {
    throw new Error("Local evaluation stub is strictly disabled outside test environments.");
  }
  const answerWords = new Set(userAnswer.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const referenceWords = (question.expected_answer.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (word) => word.length > 4
  );
  const matched = referenceWords.filter((word) => answerWords.has(word));
  const coverage = referenceWords.length ? matched.length / Math.min(referenceWords.length, 36) : 0;
  const lengthScore = Math.min(1, userAnswer.trim().length / 450);
  const tagHits = (question.tags ?? []).filter((tag) =>
    userAnswer.toLowerCase().includes(tag.replaceAll("-", " "))
  ).length;

  const score = Math.max(35, Math.min(88, Math.round(40 + coverage * 30 + lengthScore * 14 + tagHits * 4)));
  const correctness = Math.min(40, Math.round(score * 0.4));
  const depth = Math.min(25, Math.round(score * 0.25));
  const examples = Math.min(20, Math.round(score * 0.2));
  const clarity = Math.min(15, Math.max(6, score - correctness - depth - examples));

  return {
    score,
    rubric_breakdown: { correctness, depth, examples, clarity },
    strengths: "[TEST STUB] Saved answer matched baseline concepts in test mode.",
    gaps: "[TEST STUB] Local scorer cannot judge nuanced engineering depth without an active AI provider.",
    suggestions: [
      "Start with the core approach in one sentence before writing details.",
      "Add time and space complexity or trade-offs where relevant.",
      "Close with an edge case or example that proves the approach works."
    ],
    model_answer_hint:
      question.model_answer_summary ??
      question.hint ??
      "Compare your answer with the expected approach and tighten the missing details."
  };
};

export const computeSkillReviewUpdate = (input: {
  oldMastery?: number | null;
  oldEase?: number | null;
  attempts?: number | null;
  correctStreak?: number | null;
  score: number;
  now?: Date;
}) => {
  const oldMastery = Number(input.oldMastery ?? 0);
  const oldEase = Number(input.oldEase ?? 2.5);
  const attempts = Number(input.attempts ?? 0);
  const correctStreak = Number(input.correctStreak ?? 0);

  const easeFactor =
    input.score >= 80 ? oldEase + 0.1 : input.score >= 60 ? oldEase : Math.max(1.3, oldEase - 0.15);
  const hoursUntilReview = input.score >= 80 ? 72 : input.score >= 60 ? 24 : 4;
  const now = input.now ?? new Date();
  const nextReviewAt = new Date(now.getTime() + hoursUntilReview * 60 * 60 * 1000).toISOString();
  const masteryScore = attempts === 0 ? input.score : oldMastery * 0.7 + input.score * 0.3;

  return {
    mastery_score: Number(masteryScore.toFixed(2)),
    attempts: attempts + 1,
    correct_streak: input.score >= 80 ? correctStreak + 1 : 0,
    next_review_at: nextReviewAt,
    ease_factor: Number(easeFactor.toFixed(3)),
    last_practiced: now.toISOString()
  };
};

export const computeStreakUpdate = (input: {
  currentStreak?: number | null;
  lastActiveDate?: string | null;
  timeZone?: string | null;
  now?: Date;
}) => {
  const now = input.now ?? new Date();
  const tz = normalizeTimeZone(input.timeZone);
  const today = formatDateInTimeZone(now, tz);
  const yesterday = previousCalendarDate(today);
  const current = Math.max(0, Number(input.currentStreak ?? 0));

  if (input.lastActiveDate === today) {
    return { streak_days: Math.max(1, current), last_active_date: today };
  }
  if (input.lastActiveDate === yesterday) {
    return { streak_days: current + 1, last_active_date: today };
  }
  return { streak_days: 1, last_active_date: today };
};

const updateUserStreak = async (userId: string, timeZone?: string | null) => {
  const { error } = await supabase.rpc("record_user_activity_streak", {
    p_user_id: userId,
    p_timezone: timeZone ? normalizeTimeZone(timeZone) : null
  });
  if (error) {
    logger.warn({ reason: error.message, userId }, "Failed to atomically update activity streak");
  }
};

export const updateSkillAfterEvaluation = async (input: {
  userId: string;
  question: Pick<QuestionRow, "tags">;
  score: number;
}) => {
  const topic = input.question.tags?.[0] ?? "general";
  const { data, error } = await supabase.rpc("upsert_user_skill_atomic", {
    p_user_id: input.userId,
    p_topic: topic,
    p_score: input.score
  });

  if (error || !data) {
    throw new ApiError(500, "Failed to update skill mastery", error);
  }

  return data;
};

const evaluateWithLlm = async (
  question: QuestionRow,
  userAnswer: string
): Promise<{ evaluation: LlmEvaluation; totalTokens: number }> => {
  const userPrompt = buildEvaluatorUserPrompt({
    questionTitle: question.title,
    questionBody: question.body,
    expectedAnswer: question.expected_answer,
    rubric: question.rubric,
    userAnswer
  });

  const startedAt = Date.now();
  let totalTokensSum = 0;
  try {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const completion = await executeOpenAiWithRetry((client) =>
          client.chat.completions.create({
            model: config.openaiModel,
            temperature: 0.2,
            max_tokens: 800,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: evaluatorSystemPrompt },
              { role: "user", content: userPrompt }
            ]
          })
        );

        const content = completion.choices[0]?.message.content;
        if (!content) {
          throw new Error("OpenAI returned an empty evaluation");
        }

        const totalTokens =
          completion.usage?.total_tokens ??
          Math.ceil((evaluatorSystemPrompt.length + userPrompt.length + content.length) / 4);
        totalTokensSum += totalTokens;
        const evaluation = normalizeAndVerifyEvaluation(
          JSON.parse(content),
          question.id,
          userAnswer,
          question.rubric
        );
        recordAiCall({
          provider: "openai",
          status: "ok",
          durationMs: Date.now() - startedAt,
          totalTokens: totalTokensSum
        });

        return { evaluation, totalTokens: totalTokensSum };
      } catch (err) {
        lastError = err;
        if (attempt < 2) {
          logger.warn(
            { questionId: question.id, attempt, reason: err instanceof Error ? err.message : String(err) },
            "Evaluation validation failed; retrying LLM evaluation once"
          );
        }
      }
    }
    throw lastError;
  } catch (error) {
    recordAiCall({
      provider: "openai",
      status: "error",
      durationMs: Date.now() - startedAt,
      totalTokens: 0
    });
    throw error;
  }
};

const evaluateWithGemini = async (question: QuestionRow, userAnswer: string) => {
  const userPrompt = buildEvaluatorUserPrompt({
    questionTitle: question.title,
    questionBody: question.body,
    expectedAnswer: question.expected_answer,
    rubric: question.rubric,
    userAnswer
  });

  const responseSchema = {
    type: "object",
    properties: {
      score: { type: "number" },
      rubric_breakdown: {
        type: "object",
        properties: {
          correctness: { type: "number" },
          depth: { type: "number" },
          examples: { type: "number" },
          clarity: { type: "number" }
        },
        required: ["correctness", "depth", "examples", "clarity"]
      },
      strengths: { type: "string" },
      gaps: { type: "string" },
      suggestions: { type: "array", items: { type: "string" } },
      model_answer_hint: { type: "string" }
    },
    required: ["score", "rubric_breakdown", "strengths", "gaps", "suggestions", "model_answer_hint"]
  };

  let totalTokensSum = 0;
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const {
      data: result,
      totalTokens,
      model
    } = await generateGeminiJsonWithUsage<unknown>({
      systemInstruction: evaluatorSystemPrompt,
      prompt: userPrompt,
      temperature: 0.2,
      maxOutputTokens: 1200,
      enableThinking: true,
      validate: (value) => normalizeAndVerifyEvaluation(value, question.id, userAnswer, question.rubric),
      responseSchema
    });
    totalTokensSum += totalTokens;
    try {
      const evaluation = normalizeAndVerifyEvaluation(result, question.id, userAnswer, question.rubric);
      return {
        evaluation,
        model,
        totalTokens: totalTokensSum
      };
    } catch (err) {
      lastError = err;
      if (attempt < 2) {
        logger.warn(
          { questionId: question.id, attempt, reason: err instanceof Error ? err.message : String(err) },
          "AI evaluation failed rubric validation; retrying once"
        );
      }
    }
  }
  throw lastError;
};

export const evaluateSessionQuestion = async (
  sessionQuestionId: string,
  userId: string,
  options: { force?: boolean } = {}
) => {
  const startedAt = Date.now();
  if (!options.force) {
    const { data: existingEvaluation, error: existingError } =
      await findCompletedEvaluationForSessionQuestion(sessionQuestionId, userId);

    if (existingError) {
      throw new ApiError(500, "Failed to check existing evaluation", existingError);
    }
    if (existingEvaluation) {
      return existingEvaluation;
    }
  }

  const { data, error } = await findOwnedSessionQuestionForEvaluation(sessionQuestionId, userId);

  if (error || !data) {
    throw new ApiError(404, "Session question not found", error);
  }

  const sessionQuestion = data as SessionQuestionWithQuestion;
  if (sessionQuestion.sessions?.user_id !== userId) {
    throw new ApiError(404, "Session question not found");
  }
  const question = sessionQuestion.questions;
  const userAnswer = [
    sessionQuestion.user_answer?.trim()
      ? `Written Explanation:\n${sessionQuestion.user_answer.trim()}`
      : null,
    sessionQuestion.code_answer?.trim() ? `Code Solution:\n${sessionQuestion.code_answer.trim()}` : null,
    sessionQuestion.voice_transcript?.trim()
      ? `Voice Transcript:\n${sessionQuestion.voice_transcript.trim()}`
      : null
  ]
    .filter(Boolean)
    .join("\n\n");

  if (!question) {
    throw new ApiError(404, "Question not found for session question");
  }
  if (!userAnswer?.trim()) {
    throw new ApiError(400, "Cannot evaluate an empty answer");
  }

  const storedEmbedding = parseVector(question.embedding);
  let semanticSimilarity: number | null = null;

  try {
    if (storedEmbedding?.length && config.openaiApiKey) {
      const userEmbedding = await generateEmbedding(userAnswer);
      semanticSimilarity = cosineSimilarity(userEmbedding, storedEmbedding);
      await logAiEvent({
        userId,
        sessionQuestionId,
        questionId: question.id,
        phase: "semantic_similarity",
        payload: { answerLength: userAnswer.length, questionId: question.id },
        output: { semanticSimilarity },
        modelUsed: config.openaiEmbeddingModel,
        processingMs: Date.now() - startedAt
      });
    }

    if (semanticSimilarity !== null && semanticSimilarity < SEMANTIC_OFF_TOPIC_THRESHOLD) {
      const evaluation = await saveEvaluation({
        sessionQuestionId,
        userId,
        questionId: question.id,
        processingMs: Date.now() - startedAt,
        evaluation: {
          score: 5,
          status: "completed",
          rubric_breakdown: { correctness: 0, depth: 0, examples: 0, clarity: 5 },
          strengths: offTopicFeedback.strengths,
          gaps: offTopicFeedback.gaps,
          suggestions: offTopicFeedback.suggestions,
          model_answer_hint: offTopicFeedback.model_answer_hint,
          semantic_similarity: Number(semanticSimilarity.toFixed(3))
        }
      });
      await updateSkillAfterEvaluation({ userId, question, score: 5 });
      await updateUserStreak(userId);
      return evaluation;
    }

    const provider = aiProvider();
    if (provider === "local-test-stub" && config.nodeEnv !== "test") {
      throw new ApiError(503, "AI evaluation provider is not configured");
    }

    const llmStartedAt = Date.now();
    let effectiveProvider = provider;
    let effectiveModel = modelUsed();
    let llmOutcome: { evaluation: LlmEvaluation; totalTokens: number };

    if (provider === "groq" || provider === "gemini") {
      try {
        const result = await evaluateWithGemini(question, userAnswer);
        llmOutcome = result;
        effectiveModel = result.model ?? effectiveModel;
      } catch (geminiError) {
        if (!config.openaiApiKey) {
          throw geminiError;
        }
        logger.warn(
          {
            questionId: question.id,
            reason: geminiError instanceof Error ? geminiError.message : String(geminiError)
          },
          "AI evaluation failed; failing over to OpenAI"
        );
        effectiveProvider = "openai";
        effectiveModel = config.openaiModel;
        llmOutcome = await evaluateWithLlm(question, userAnswer);
      }
    } else if (provider === "openai") {
      llmOutcome = await evaluateWithLlm(question, userAnswer);
    } else {
      llmOutcome = { evaluation: scoreLocally(question, userAnswer), totalTokens: 0 };
    }
    const llmEvaluation = llmOutcome.evaluation;
    const answerSha256 = createHash("sha256").update(userAnswer).digest("hex");
    await logAiEvent({
      userId,
      sessionQuestionId,
      questionId: question.id,
      phase: effectiveProvider === "local-test-stub" ? "local_test_stub_evaluation" : "llm_evaluation",
      payload: {
        question: { id: question.id, title: question.title },
        answerSha256,
        answerLength: userAnswer.length,
        ...(config.logFullEvalAnswerText ? { answer: userAnswer } : {})
      },
      output: config.logFullEvalAnswerText
        ? llmEvaluation
        : { score: llmEvaluation.score, rubric_breakdown: llmEvaluation.rubric_breakdown },
      modelUsed: effectiveModel,
      processingMs: Date.now() - llmStartedAt
    });

    const evaluation = await saveEvaluation({
      sessionQuestionId,
      userId,
      questionId: question.id,
      processingMs: Date.now() - startedAt,
      modelUsed: effectiveModel,
      evaluation: {
        score: Number(llmEvaluation.score.toFixed(2)),
        status: "completed",
        rubric_breakdown: llmEvaluation.rubric_breakdown,
        strengths: llmEvaluation.strengths,
        gaps: llmEvaluation.gaps,
        suggestions: llmEvaluation.suggestions,
        model_answer_hint: llmEvaluation.model_answer_hint,
        semantic_similarity: semanticSimilarity === null ? null : Number(semanticSimilarity.toFixed(3))
      }
    });

    await updateSkillAfterEvaluation({ userId, question, score: llmEvaluation.score });
    await updateUserStreak(userId);
    await recordUserTokenUsage(userId, "evaluations_daily", "UTC", llmOutcome.totalTokens);
    cache.clearPrefix(`analytics:bundle:${userId}`);
    cache.clearPrefix("analytics:leaderboard");
    return evaluation;
  } catch (error) {
    await logAiEvent({
      userId,
      sessionQuestionId,
      questionId: question.id,
      phase: "evaluation_failed",
      payload: { questionId: question.id, answerLength: userAnswer.length },
      error,
      modelUsed: modelUsed(),
      processingMs: Date.now() - startedAt
    });

    await saveEvaluation({
      sessionQuestionId,
      userId,
      questionId: question.id,
      processingMs: Date.now() - startedAt,
      modelUsed: modelUsed(),
      evaluation: {
        score: null,
        status: "failed",
        rubric_breakdown: {},
        strengths: "",
        gaps: "The AI evaluation could not be completed. Please retry the evaluation.",
        suggestions: [],
        model_answer_hint: null,
        semantic_similarity: semanticSimilarity === null ? null : Number(semanticSimilarity.toFixed(3)),
        error_message: error instanceof Error ? error.message : String(error)
      }
    });

    throw new ApiError(
      503,
      "AI evaluation service is temporarily unavailable. Please try again shortly.",
      error
    );
  }
};
