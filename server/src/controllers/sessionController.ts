import { z } from "zod";
import { ApiError, asyncHandler } from "../middleware/errorHandler";
import { requireUser } from "../middleware/authMiddleware";
import {
  abandonOwnedSession,
  completeOwnedSession,
  createOwnedSessionWithQuestions,
  findActiveMatchingSession,
  findOwnedSession,
  findOwnedSessionQuestionByQuestionId,
  findOwnedSessionWithDetails,
  getOwnedSessionQuestionIds,
  listOwnedSessions,
  saveOwnedSessionQuestionAnswer,
  updateOwnedSession
} from "../repositories/sessionRepository";
import {
  clearEvaluationsForSessionQuestion,
  listCompletedEvaluationsForSessionQuestions
} from "../repositories/evaluationRepository";
import { cache } from "../services/redis/cache";
import { sanitizeSessionQuestionsPayload } from "../lib/questionSanitizer";
import {
  assertQuestionAccessAllowed,
  consumeMockSessionQuota,
  getEntitlementsForPlan,
  refundMockSessionQuota
} from "../services/entitlements";
import { getQuestionById } from "../services/supabase/questions";
import { loadResumeQuestions, loadTopicQuestions, resolveTopic } from "../services/supabase/topicQuestions";
import { enqueueMockCompletionJob } from "../jobs/queue";

const MAX_ANSWER_LENGTH = 20_000;
const MAX_TIME_SPENT_SECS = 14_400;
const MAX_HINTS_USED = 10;

const clampInt = (value: number, min: number, max: number) => {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
};

const createSessionSchema = z.object({
  mode: z.enum(["practice", "mock", "voice", "code", "timed_challenge"]).default("practice"),
  questionId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  difficultyFilter: z.enum(["easy", "medium", "hard"]).optional(),
  questionCount: z.number().int().min(1).max(20).default(5),
  companyFilter: z.string().min(1).optional(),
  topicFilter: z.string().min(1).optional(),
  resumeId: z.string().uuid().optional()
});

const answerSchema = z.object({
  questionId: z.string().uuid(),
  userAnswer: z.string().max(MAX_ANSWER_LENGTH).optional(),
  voiceTranscript: z.string().max(MAX_ANSWER_LENGTH).optional(),
  codeAnswer: z.string().max(MAX_ANSWER_LENGTH).optional(),
  timeSpent: z.coerce.number().default(0),
  hintsUsed: z.coerce.number().default(0)
});

export const createSession = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const body = createSessionSchema.parse(req.body);
  const topic = resolveTopic(body.topicFilter);

  const consumedMockQuota = body.mode === "mock";
  if (consumedMockQuota) {
    await consumeMockSessionQuota(user);
  }

  try {
    let questions: Awaited<ReturnType<typeof loadTopicQuestions>> = [];
    if (body.questionId) {
      const { data: exactQuestion, error: exactError } = await getQuestionById(body.questionId, user.id);
      if (exactError && exactError.code !== "PGRST116")
        throw new ApiError(500, "Failed to load selected question", exactError);
      if (exactQuestion) {
        assertQuestionAccessAllowed(user.profile, exactQuestion as { is_premium?: boolean | null });
        questions = [exactQuestion as unknown as Awaited<ReturnType<typeof loadTopicQuestions>>[number]];
      }
    } else if (body.resumeId) {
      questions = await loadResumeQuestions(
        body.resumeId,
        user.id,
        body.questionCount,
        body.difficultyFilter
      );
    } else {
      questions = await loadTopicQuestions(body);
    }

    if (!questions.length) throw new ApiError(404, "No matching questions found");

    const {
      session,
      sessionQuestions,
      error: createError
    } = await createOwnedSessionWithQuestions(user.id, {
      mode: body.mode,
      category_id: body.categoryId ?? null,
      difficulty_filter: body.difficultyFilter ?? null,
      question_count: questions.length,
      company_filter: body.companyFilter ?? null,
      metadata: {
        createdFrom: "api",
        topicFilter: topic?.value ?? null,
        topicLabel: topic?.label ?? null,
        resumeId: body.resumeId ?? null,
        source: body.resumeId ? "resume" : topic ? "topic" : "general"
      },
      question_ids: questions.map((question) => question.id)
    });

    if (createError || !session) throw new ApiError(500, "Failed to create session", createError);

    const safeSessionQuestions = sanitizeSessionQuestionsPayload(sessionQuestions, {
      revealExpectedAnswer: false
    });

    return res.status(201).json({
      session,
      firstQuestion: safeSessionQuestions[0] ?? null,
      sessionQuestions: safeSessionQuestions
    });
  } catch (error) {
    if (consumedMockQuota) {
      await refundMockSessionQuota(user);
    }
    throw error;
  }
});

export const getSession = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const id = z.string().uuid().parse(req.params.id);
  const { data, error } = await findOwnedSessionWithDetails(id, user.id);
  if (error || !data) throw new ApiError(404, "Session not found", error);
  const row = data as Record<string, unknown>;
  const safeSession = Array.isArray(row.session_questions)
    ? {
        ...row,
        session_questions: sanitizeSessionQuestionsPayload(
          row.session_questions as Array<Record<string, unknown>>,
          { revealExpectedAnswer: false }
        )
      }
    : row;
  return res.json({ session: safeSession });
});

export const getSessionStatus = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const id = z.string().uuid().parse(req.params.id);
  const { data: session, error } = await findOwnedSession(id, user.id);
  if (error || !session) throw new ApiError(404, "Session not found", error);

  const metadata = (session.metadata ?? {}) as Record<string, unknown>;
  const scorecardStatus =
    typeof metadata.scorecardStatus === "string"
      ? metadata.scorecardStatus
      : session.mode === "mock"
        ? metadata.scorecard
          ? "completed"
          : session.status === "completed"
            ? "queued"
            : "pending"
        : "not_applicable";

  return res.json({
    sessionId: session.id,
    status: session.status,
    scorecardStatus,
    completedAt: session.completed_at ?? null,
    overallScore: session.overall_score ?? null,
    reportEmail: metadata.reportEmail ?? null
  });
});

export const answerSessionQuestion = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const sessionId = z.string().uuid().parse(req.params.id);
  const body = answerSchema.parse(req.body);

  const { data: session, error: sessionError } = await findOwnedSession(sessionId, user.id);
  if (sessionError || !session) throw new ApiError(404, "Session not found", sessionError);
  if (session.status === "abandoned") {
    throw new ApiError(409, "This session was discarded and can no longer accept new answers.");
  }
  if (session.status !== "active") {
    throw new ApiError(409, "Completed or inactive sessions cannot accept new answers.");
  }

  const answerText = body.userAnswer ?? body.voiceTranscript ?? body.codeAnswer;
  if (!answerText?.trim()) throw new ApiError(400, "Answer text is required");

  const { data: existing, error: lookupError } = await findOwnedSessionQuestionByQuestionId(
    sessionId,
    body.questionId,
    user.id
  );
  if (lookupError || !existing) {
    throw new ApiError(404, "Question does not belong to this session", lookupError);
  }

  const requestedTime = clampInt(body.timeSpent, 0, MAX_TIME_SPENT_SECS);
  const startedMs = session.started_at ? new Date(session.started_at).getTime() : Number.NaN;
  const serverElapsedCap = Number.isFinite(startedMs)
    ? Math.max(0, Math.min(MAX_TIME_SPENT_SECS, Math.ceil((Date.now() - startedMs) / 1000) + 60))
    : MAX_TIME_SPENT_SECS;

  const payload = {
    question_id: body.questionId,
    user_answer: body.userAnswer?.slice(0, MAX_ANSWER_LENGTH) ?? null,
    voice_transcript: body.voiceTranscript?.slice(0, MAX_ANSWER_LENGTH) ?? null,
    code_answer: body.codeAnswer?.slice(0, MAX_ANSWER_LENGTH) ?? null,
    time_spent_secs: Math.min(requestedTime, serverElapsedCap),
    hints_used: clampInt(body.hintsUsed, 0, MAX_HINTS_USED),
    submitted_at: new Date().toISOString(),
    order_index: Number(existing.order_index)
  };

  const { data: sessionQuestion, error } = await saveOwnedSessionQuestionAnswer(
    sessionId,
    user.id,
    existing.id,
    payload
  );
  if (error || !sessionQuestion) throw new ApiError(500, "Failed to save answer", error);

  const { error: deleteEvaluationError } = await clearEvaluationsForSessionQuestion(
    sessionQuestion.id,
    user.id
  );
  if (deleteEvaluationError) {
    throw new ApiError(500, "Failed to clear old evaluation", deleteEvaluationError);
  }

  return res.status(200).json({ sessionQuestion });
});

export const completeSession = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const sessionId = z.string().uuid().parse(req.params.id);

  const owned = await getOwnedSessionQuestionIds(sessionId, user.id);
  if (!owned.owned || !owned.session) {
    throw new ApiError(404, "Session not found", owned.error);
  }
  if (owned.error) {
    throw new ApiError(500, "Failed to load session answers", owned.error);
  }

  const existingMetadata = { ...((owned.session.metadata ?? {}) as Record<string, unknown>) };
  if (owned.session.status === "abandoned") {
    throw new ApiError(409, "This session was discarded and cannot be completed.");
  }
  if (owned.session.status === "completed") {
    const scorecardStatus =
      typeof existingMetadata.scorecardStatus === "string"
        ? existingMetadata.scorecardStatus
        : owned.session.mode === "mock"
          ? existingMetadata.scorecard
            ? "completed"
            : "queued"
          : "not_applicable";
    return res.json({
      session: owned.session,
      reportEmail: (existingMetadata.reportEmail as Record<string, unknown> | null | undefined) ?? null,
      scorecardStatus
    });
  }

  const { data: evaluations, error: evalError } = await listCompletedEvaluationsForSessionQuestions(
    owned.ids,
    user.id
  );
  if (evalError) throw new ApiError(500, "Failed to load evaluations", evalError);

  const scores = (evaluations ?? []).map((row) => Number(row.score)).filter(Number.isFinite);
  const overallScore = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;

  const isMock = owned.session.mode === "mock";
  const initialScorecardStatus = isMock ? "queued" : "not_applicable";
  const emailIdempotencyKey = `mock-report:${sessionId}`;
  const queuedEmailStatus = isMock
    ? user.profile.mock_report_emails_enabled
      ? { status: "queued" as const, idempotencyKey: emailIdempotencyKey }
      : {
          status: "skipped" as const,
          reason: "Mock report emails are disabled in settings",
          idempotencyKey: emailIdempotencyKey
        }
    : null;

  const updatedMetadata = {
    ...existingMetadata,
    scorecardStatus: initialScorecardStatus,
    ...(queuedEmailStatus ? { reportEmail: queuedEmailStatus } : {})
  };

  const { data, error } = await completeOwnedSession(sessionId, user.id, overallScore, updatedMetadata);
  if (error && error.code !== "PGRST116") throw new ApiError(500, "Failed to complete session", error);

  // Lost atomic transition race against a concurrent complete/abandon call -> check latest status
  if (!data) {
    const { data: latest } = await findOwnedSession(sessionId, user.id);
    if (!latest) throw new ApiError(404, "Session not found");
    if (latest.status === "abandoned") {
      throw new ApiError(409, "This session was discarded and cannot be completed.");
    }
    const latestMeta = (latest.metadata ?? {}) as Record<string, unknown>;
    return res.json({
      session: latest,
      reportEmail: (latestMeta.reportEmail as Record<string, unknown> | null | undefined) ?? null,
      scorecardStatus:
        typeof latestMeta.scorecardStatus === "string"
          ? latestMeta.scorecardStatus
          : latest.mode === "mock"
            ? "queued"
            : "not_applicable"
    });
  }

  cache.clearPrefix(`analytics:bundle:${user.id}`);
  cache.clearPrefix("analytics:leaderboard");

  if (isMock) {
    await enqueueMockCompletionJob({
      sessionId,
      userId: user.id,
      email: user.email,
      sendReportEmail: Boolean(user.profile.mock_report_emails_enabled),
      emailIdempotencyKey
    });
  }

  return res.json({
    session: data,
    reportEmail: queuedEmailStatus,
    scorecardStatus: initialScorecardStatus
  });
});

export const retrySessionScorecard = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const sessionId = z.string().uuid().parse(req.params.id);

  const { data: session, error } = await findOwnedSession(sessionId, user.id);
  if (error || !session) throw new ApiError(404, "Session not found", error);
  if (session.mode !== "mock") {
    throw new ApiError(400, "Scorecard retry is only supported for mock interviews");
  }
  if (session.status !== "completed") {
    throw new ApiError(409, "Complete the mock interview before generating a scorecard");
  }

  const meta = { ...((session.metadata ?? {}) as Record<string, unknown>) };
  if (meta.scorecardStatus === "completed" && meta.scorecard) {
    return res.json({ sessionId, scorecardStatus: "completed" });
  }
  if (meta.scorecardStatus === "queued" || meta.scorecardStatus === "processing") {
    return res.status(202).json({ sessionId, scorecardStatus: meta.scorecardStatus });
  }

  delete meta.scorecardError;
  meta.scorecardStatus = "queued";

  const { error: updateErr } = await updateOwnedSession(sessionId, user.id, { metadata: meta });
  if (updateErr) throw new ApiError(500, "Failed to update session scorecard status", updateErr);

  await enqueueMockCompletionJob(
    {
      sessionId,
      userId: user.id,
      email: user.email,
      sendReportEmail: Boolean(user.profile.mock_report_emails_enabled),
      emailIdempotencyKey: `mock-report:${sessionId}`
    },
    { resetOnRetry: true }
  );

  return res.status(202).json({ sessionId, scorecardStatus: "queued" });
});

export const getSessionResults = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const id = z.string().uuid().parse(req.params.id);
  const { data, error } = await findOwnedSessionWithDetails(id, user.id);
  if (error || !data) throw new ApiError(404, "Session results not found", error);
  const row = data as Record<string, unknown>;
  const revealExpectedAnswer =
    row.status === "completed" && getEntitlementsForPlan(user.profile.plan).canAccessPremiumQuestions;
  const safeSession = Array.isArray(row.session_questions)
    ? {
        ...row,
        session_questions: sanitizeSessionQuestionsPayload(
          row.session_questions as Array<Record<string, unknown>>,
          { revealExpectedAnswer }
        )
      }
    : row;
  return res.json({ session: safeSession });
});

export const listSessions = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const limit = z.coerce.number().int().min(1).max(50).default(20).parse(req.query.limit);
  const cursor = z.coerce.number().int().min(0).default(0).parse(req.query.cursor);

  const { data, error, count } = await listOwnedSessions(user.id, limit, cursor);
  if (error) throw new ApiError(500, "Failed to load sessions", error);
  return res.json({
    sessions: data ?? [],
    nextCursor: (data?.length ?? 0) === limit ? cursor + limit : null,
    total: count ?? 0
  });
});

const activeMatchQuerySchema = z.object({
  mode: z.enum(["practice", "mock", "voice", "code", "timed_challenge"]).default("practice"),
  topicFilter: z.string().optional(),
  companyFilter: z.string().optional(),
  resumeId: z.string().uuid().optional()
});

export const getActiveMatchingSession = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const query = activeMatchQuerySchema.parse(req.query);
  const resolvedTopic = query.topicFilter
    ? (resolveTopic(query.topicFilter)?.value ?? query.topicFilter)
    : null;

  const { data, error } = await findActiveMatchingSession(user.id, {
    mode: query.mode,
    topicFilter: resolvedTopic,
    companyFilter: query.companyFilter?.trim() || null,
    resumeId: query.resumeId ?? null
  });
  if (error) throw new ApiError(500, "Failed to check active sessions", error);
  return res.json({ session: data ?? null });
});

export const abandonSession = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const id = z.string().uuid().parse(req.params.id);

  const { data: existing, error: findError } = await findOwnedSession(id, user.id);
  if (findError || !existing) throw new ApiError(404, "Session not found", findError);

  if (existing.status === "completed") {
    throw new ApiError(409, "Completed sessions cannot be discarded");
  }
  if (existing.status === "abandoned") {
    return res.json({ session: existing });
  }

  const { data: updated, error: updateError } = await abandonOwnedSession(id, user.id);
  if (updateError || !updated) {
    throw new ApiError(409, "Session could not be discarded", updateError);
  }

  return res.json({ session: updated });
});
