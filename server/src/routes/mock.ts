import { Router } from "express";
import { z } from "zod";
import { authMiddleware, requireUser } from "../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../middleware/errorHandler";
import { stripPii } from "../lib/pii";
import { sanitizeSessionQuestionsPayload } from "../lib/questionSanitizer";
import { DEFAULT_INTERVIEW_RUBRIC } from "../lib/rubric";
import { findOwnedResume } from "../repositories/resumeRepository";
import {
  appendOwnedMockMessages,
  attachQuestionsToOwnedSession,
  findOwnedMockSessionQuestion,
  findOwnedSession,
  findOwnedSessionWithDetails,
  getNextMockOrderIndex,
  getOwnedSessionScores,
  insertOwnedSession,
  listOwnedMockMessages,
  saveOwnedSessionQuestionAnswer,
  updateOwnedSession
} from "../repositories/sessionRepository";
import { supabase } from "../services/supabase/client";
import {
  consumeMockSessionQuota,
  getEntitlementsForPlan,
  refundMockSessionQuota
} from "../services/entitlements";
import { buildMockTurn, computeMockPhase, computeRemainingSeconds } from "../services/ai/mockInterviewer";
import { evaluateSessionQuestion } from "../services/ai/evaluator";
import { resolveTopic } from "../services/supabase/topicQuestions";
import { mockInterviewLimiter } from "../middleware/rateLimiter";
import type { MockStrictness } from "../types";

const MAX_MOCK_TRANSCRIPT_MESSAGES = 24;
const MAX_MOCK_MESSAGE_CHARS = 4_000;
const MAX_RESUME_CONTEXT_CHARS = 8_000;
const MAX_MOCK_TURNS = 15;

const router = Router();
router.use(authMiddleware);

const startSchema = z.object({
  role: z.string().trim().min(2).max(120),
  company: z.string().trim().max(120).optional(),
  topicFilter: z.string().trim().min(1).max(120).optional(),
  resumeId: z.string().uuid().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  strictness: z.enum(["friendly", "standard", "ruthless"]).default("standard"),
  duration: z.union([z.literal(15), z.literal(30), z.literal(45)]).default(30)
});

// Server-authoritative respond schema: ignores client-supplied role/company/difficulty/transcript.
const respondSchema = z.object({
  mockSessionId: z.string().uuid(),
  sessionQuestionId: z.string().uuid().optional(),
  answer: z.string().trim().min(1).max(10_000)
});

const integritySchema = z.object({
  sessionId: z.string().uuid(),
  type: z.string().min(1).max(80),
  label: z.string().min(1).max(180),
  createdAt: z.string().datetime().optional()
});

const rubric = DEFAULT_INTERVIEW_RUBRIC;

const boundTranscript = (items: unknown): Array<{ role: "assistant" | "user"; content: string }> => {
  if (!Array.isArray(items)) return [];
  return items
    .filter((entry): entry is { role?: unknown; content?: unknown } =>
      Boolean(entry && typeof entry === "object")
    )
    .map((entry) => ({
      role: entry.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(entry.content ?? "").slice(0, MAX_MOCK_MESSAGE_CHARS)
    }))
    .filter((entry) => entry.content.length > 0)
    .slice(-MAX_MOCK_TRANSCRIPT_MESSAGES);
};

const buildWelcome = (duration: number, topic?: string, resumeId?: string) => {
  const focus = resumeId ? "some of the work on your resume" : topic || "your experience";
  return (
    `Hi, I’m Zara. It’s nice to meet you! We have ${duration} minutes together, and today we’ll focus on ${focus}.\n\n` +
    "Before we dive in, could you tell me a little about yourself and what you’ve been working on lately?"
  );
};

const readResumeContext = async (resumeId: string, userId: string) => {
  const { data, error } = await findOwnedResume(resumeId, userId);

  if (error || !data) throw new ApiError(404, "Resume not found", error);
  const experience = (data.extracted_experience ?? {}) as Record<string, unknown>;
  const sanitizedPreview = stripPii(String(experience.textPreview ?? ""), MAX_RESUME_CONTEXT_CHARS);
  return [
    `Extracted skills: ${(data.extracted_skills ?? []).join(", ") || "not extracted"}`,
    `Resume highlights: ${sanitizedPreview || "Text preview unavailable. Use extracted skills and prior resume-generated questions."}`
  ].join("\n");
};

const insertGeneratedQuestion = async (input: {
  ownerUserId: string;
  categoryId?: string | null;
  sessionId: string;
  title: string;
  body: string;
  expected_answer: string;
  hint: string;
  tags: string[];
  difficulty: "easy" | "medium" | "hard";
  company?: string;
}) => {
  const safeTitle = stripPii(input.title, 240);
  const safeBody = stripPii(input.body, 4_000);
  const safeExpected = stripPii(input.expected_answer, 4_000);
  const safeHint = stripPii(input.hint, 500);

  const { data, error } = await supabase
    .from("questions")
    .insert({
      category_id: input.categoryId ?? null,
      owner_user_id: input.ownerUserId,
      session_id: input.sessionId,
      title: safeTitle,
      body: safeBody,
      expected_answer: safeExpected,
      rubric,
      difficulty: input.difficulty,
      tags: input.tags,
      company_tags: input.company ? [stripPii(input.company, 80)] : [],
      estimated_minutes: 8,
      hint: safeHint,
      model_answer_summary: safeExpected.slice(0, 240),
      is_premium: false,
      is_published: false
    })
    .select("*, categories(name, slug, color, icon)")
    .single();

  if (error || !data) throw new ApiError(500, "Failed to save generated mock question", error);
  return data;
};

const attachQuestion = async (sessionId: string, userId: string, questionId: string, orderIndex: number) => {
  const { data, error } = await attachQuestionsToOwnedSession(sessionId, userId, [
    { question_id: questionId, order_index: orderIndex }
  ]);
  const first = Array.isArray(data) ? data[0] : data;
  if (error || !first) throw new ApiError(500, "Failed to attach mock question", error);
  return first;
};

const refreshMockScore = async (sessionId: string, userId: string) => {
  const scores = await getOwnedSessionScores(sessionId, userId);
  const overall = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  await updateOwnedSession(sessionId, userId, { overall_score: overall });
};

const recordMockAnswer = async (sessionId: string, userId: string, body: z.infer<typeof respondSchema>) => {
  const { data: current, error: currentError } = await findOwnedMockSessionQuestion(
    sessionId,
    userId,
    body.sessionQuestionId
  );

  if (currentError || !current) throw new ApiError(404, "Current mock question not found", currentError);

  const { error: answerError } = await saveOwnedSessionQuestionAnswer(sessionId, userId, current.id, {
    question_id: current.question_id,
    user_answer: body.answer,
    voice_transcript: current.voice_transcript ?? null,
    code_answer: current.code_answer ?? null,
    time_spent_secs: Number(current.time_spent_secs ?? 0),
    hints_used: Number(current.hints_used ?? 0),
    submitted_at: new Date().toISOString(),
    order_index: Number(current.order_index ?? 1)
  });
  if (answerError) throw new ApiError(500, "Failed to save mock answer", answerError);

  const nextOrder = await getNextMockOrderIndex(sessionId, userId);
  if (nextOrder > MAX_MOCK_TURNS) {
    throw new ApiError(
      409,
      `Mock interview reached the maximum limit of ${MAX_MOCK_TURNS} turns. Please end the session to view your scorecard.`,
      { code: "MOCK_TURN_LIMIT" }
    );
  }
  const evaluation = await evaluateSessionQuestion(current.id, userId, { force: true });
  await refreshMockScore(sessionId, userId);

  return {
    nextOrder,
    evaluation,
    question: {
      title: current.questions?.title ?? "Previous question",
      body: current.questions?.body ?? null
    }
  };
};

router.post(
  "/start",
  mockInterviewLimiter,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const body = startSchema.parse(req.body);
    await consumeMockSessionQuota(user);
    try {
      // Validate ownership before starting the timer, but don't send the resume to AI until the candidate replies.
      if (body.resumeId) {
        const { data, error } = await findOwnedResume(body.resumeId, user.id);
        if (error || !data) throw new ApiError(404, "Resume not found", error);
      }
      const topic = body.resumeId ? null : resolveTopic(body.topicFilter);
      const { data: category } = topic?.categorySlug
        ? await supabase.from("categories").select("id").eq("slug", topic.categorySlug).maybeSingle()
        : { data: null };
      const topicLabel = topic?.value === "go" ? "Go" : topic?.label;
      const openingMessage = buildWelcome(body.duration, topicLabel, body.resumeId);
      const { data: session, error: sessionError } = await insertOwnedSession(user.id, {
        mode: "mock",
        category_id: category?.id ?? null,
        difficulty_filter: body.difficulty,
        question_count: 0,
        company_filter: body.company ?? null,
        metadata: {
          role: body.role,
          company: body.company ?? null,
          duration: body.duration,
          strictness: body.strictness,
          phase: "intro",
          hasUnscoredIntro: true,
          transcript: [{ role: "assistant", content: openingMessage }],
          topicFilter: topic?.value ?? null,
          topicLabel: topicLabel ?? null,
          resumeId: body.resumeId ?? null,
          source: body.resumeId ? "resume" : topic ? "topic" : "general"
        }
      });
      if (sessionError || !session) throw new ApiError(500, "Failed to start mock interview", sessionError);

      const { error: messageError } = await appendOwnedMockMessages(session.id, user.id, [
        { role: "assistant", content: openingMessage, turnIndex: 1 }
      ]);
      if (messageError) throw new ApiError(500, "Failed to save interview welcome", messageError);

      return res.status(201).json({
        session,
        firstQuestion: null,
        sessionQuestion: null,
        phase: "intro",
        remainingSeconds: computeRemainingSeconds(session.started_at, body.duration),
        strictness: body.strictness,
        message: openingMessage
      });
    } catch (error) {
      await refundMockSessionQuota(user);
      throw error;
    }
  })
);

router.post(
  "/respond",
  mockInterviewLimiter,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const body = respondSchema.parse(req.body);

    const { data: session, error } = await findOwnedSession(body.mockSessionId, user.id);
    if (error || !session) throw new ApiError(404, "Mock session not found", error);
    if (session.status !== "active") {
      throw new ApiError(409, "This mock interview session has already ended.");
    }

    const metadata = (session.metadata ?? {}) as Record<string, unknown>;
    const durationMinutes = Number(metadata.duration ?? 30);
    const remainingSeconds = computeRemainingSeconds(session.started_at, durationMinutes);
    if (remainingSeconds <= 0) {
      throw new ApiError(
        409,
        "Mock interview time limit reached. Please end the session to view your scorecard.",
        {
          code: "MOCK_TIMEOUT"
        }
      );
    }

    // Read authoritative interview parameters exclusively from stored server session state.
    const role =
      typeof metadata.role === "string" && metadata.role.trim() ? metadata.role : "Software Engineer";
    const company =
      typeof session.company_filter === "string" && session.company_filter.trim()
        ? session.company_filter
        : typeof metadata.company === "string" && metadata.company.trim()
          ? metadata.company
          : undefined;
    const difficulty = (
      ["easy", "medium", "hard"].includes(String(session.difficulty_filter))
        ? String(session.difficulty_filter)
        : "medium"
    ) as "easy" | "medium" | "hard";
    const source = String(metadata.source ?? "general");
    const resumeId = typeof metadata.resumeId === "string" ? metadata.resumeId : null;
    const topicFilter = String(metadata.topicLabel ?? metadata.topicFilter ?? "") || undefined;
    const strictness = (
      ["friendly", "standard", "ruthless"].includes(String(metadata.strictness))
        ? String(metadata.strictness)
        : "standard"
    ) as MockStrictness;

    // Older sessions labelled their first graded question "intro". Only new sessions have a warm-up.
    const hasIntro = metadata.hasUnscoredIntro === true;
    const isIntroduction = hasIntro && session.question_count === 0;
    const expectsQuestionId = hasIntro && !isIntroduction;
    if ((expectsQuestionId && !body.sessionQuestionId) || (isIntroduction && body.sessionQuestionId)) {
      throw new ApiError(409, "This interview has moved on. Refresh to see the current question.");
    }
    const previous = isIntroduction ? null : await recordMockAnswer(session.id, user.id, body);
    const nextOrder = previous?.nextOrder ?? 1;
    // Count the greeting for transcript order and phase transitions only.
    const turnNumber = nextOrder + (hasIntro ? 1 : 0);
    const phase = computeMockPhase({
      turnCount: turnNumber,
      startedAt: session.started_at,
      durationMinutes
    });

    const { data: dbMessages } = await listOwnedMockMessages(session.id, user.id, MAX_MOCK_TURNS * 2 + 1);
    const storedTranscript = dbMessages.length
      ? boundTranscript(dbMessages)
      : boundTranscript(metadata.transcript);
    const transcript = boundTranscript([
      ...storedTranscript,
      { role: "user" as const, content: body.answer }
    ]);

    const resumeContext =
      source === "resume" && resumeId ? await readResumeContext(resumeId, user.id) : undefined;
    const turn = await buildMockTurn({
      userId: user.id,
      role,
      company,
      topicFilter,
      difficulty,
      strictness,
      phase,
      resumeContext,
      previousQuestion: previous?.question,
      previousAnswer: previous ? body.answer : undefined,
      evaluation: previous?.evaluation,
      transcript
    });

    const nextQuestion = await insertGeneratedQuestion({
      ...turn.next_question,
      ...(isIntroduction && source === "topic"
        ? {
            categoryId: session.category_id,
            difficulty,
            tags: [...new Set([String(metadata.topicFilter), ...turn.next_question.tags])]
          }
        : {}),
      ownerUserId: user.id,
      sessionId: session.id,
      company
    });
    const nextSessionQuestion = await attachQuestion(session.id, user.id, nextQuestion.id, nextOrder);
    // The title is a label for the scorecard. Only the conversational body belongs in chat and speech.
    const reply = nextQuestion.body;
    const nextTranscript = boundTranscript([...transcript, { role: "assistant", content: reply }]);
    const { error: messageError } = await appendOwnedMockMessages(session.id, user.id, [
      { role: "user", content: body.answer, turnIndex: turnNumber * 2 - 2 },
      { role: "assistant", content: reply, turnIndex: turnNumber * 2 - 1 }
    ]);
    if (messageError) throw new ApiError(500, "Failed to save interview messages", messageError);
    const { error: updateError } = await updateOwnedSession(session.id, user.id, {
      question_count: nextSessionQuestion.order_index,
      metadata: { ...metadata, phase, strictness, transcript: nextTranscript }
    });
    if (updateError) throw new ApiError(500, "Failed to advance interview", updateError);

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    });

    for (const word of reply.split(/(\s+)/)) {
      if (word) res.write(`event: chunk\ndata: ${JSON.stringify({ text: word })}\n\n`);
    }

    res.write(
      `event: meta\ndata: ${JSON.stringify({
        sessionQuestionId: nextSessionQuestion.id,
        questionId: nextQuestion.id,
        phase,
        strictness,
        remainingSeconds,
        evaluation: previous?.evaluation
      })}\n\n`
    );
    res.write("event: done\ndata: {}\n\n");
    return res.end();
  })
);

router.get(
  "/:id/report",
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const id = z.string().uuid().parse(req.params.id);
    const { data, error } = await findOwnedSessionWithDetails(id, user.id);
    if (error || !data) throw new ApiError(404, "Mock report not found", error);
    const row = data as Record<string, unknown>;
    const revealExpectedAnswer =
      row.status === "completed" && getEntitlementsForPlan(user.profile.plan).canAccessPremiumQuestions;
    const safeReport = Array.isArray(row.session_questions)
      ? {
          ...row,
          session_questions: sanitizeSessionQuestionsPayload(
            row.session_questions as Array<Record<string, unknown>>,
            { revealExpectedAnswer }
          )
        }
      : row;
    return res.json({ report: safeReport });
  })
);

router.post(
  "/integrity",
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const body = integritySchema.parse(req.body);
    const { data: session, error } = await findOwnedSession(body.sessionId, user.id);

    if (error || !session) throw new ApiError(404, "Mock session not found", error);

    const metadata = (session.metadata ?? {}) as Record<string, unknown>;
    const existing = Array.isArray(metadata.integrityEvents) ? metadata.integrityEvents : [];
    const event = {
      type: body.type,
      label: body.label,
      createdAt: body.createdAt ?? new Date().toISOString()
    };
    const integrityEvents = [...existing, event].slice(-100);

    const { error: updateError } = await updateOwnedSession(body.sessionId, user.id, {
      metadata: { ...metadata, integrityEvents }
    });

    if (updateError) throw new ApiError(500, "Failed to save integrity event", updateError);
    return res.status(201).json({ event, count: integrityEvents.length });
  })
);

export default router;
