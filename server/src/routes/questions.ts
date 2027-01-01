import { Router } from "express";
import { z } from "zod";
import { authMiddleware, requireUser } from "../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../middleware/errorHandler";
import { cache } from "../services/redis/cache";
import { sanitizeQuestionRecord } from "../lib/questionSanitizer";
import { classifyQuestionFormat, type ClassifiableQuestion } from "../lib/questionFormat";
import { assertQuestionAccessAllowed, getEntitlementsForPlan } from "../services/entitlements";
import { getDailyQuestions, getQuestionById, listQuestions } from "../services/supabase/questions";
import { supabase } from "../services/supabase/client";
import { getTopicOptions } from "../services/supabase/topicQuestions";
import { getEditionStatus } from "../services/supabase/questionRefresh";

const router = Router();
router.use(authMiddleware);

const QUESTION_CACHE_TTL_SECONDS = 600;
const inflightQuestionRequests = new Map<string, Promise<unknown>>();

const withSingleFlight = async <T>(key: string, loader: () => Promise<T>): Promise<T> => {
  const existing = inflightQuestionRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = loader().finally(() => {
    inflightQuestionRequests.delete(key);
  });
  inflightQuestionRequests.set(key, promise);
  return promise;
};

const querySchema = z.object({
  scope: z.literal("resume").optional(),
  category: z.string().optional(),
  section: z.enum(["coding", "written"]).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  company: z.string().optional(),
  topic: z.string().optional(),
  edition: z.string().optional(),
  search: z.string().optional(),
  sort: z.enum(["newest", "difficulty", "avg", "attempted"]).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.coerce.number().int().min(0).default(0)
});

const hideAnswerForFreeUser = (question: Record<string, unknown>, plan: string) => {
  const sanitized = sanitizeQuestionRecord(question, {
    revealExpectedAnswer: getEntitlementsForPlan(plan).canAccessPremiumQuestions
  });
  return {
    ...sanitized,
    format:
      (sanitized.format as "coding" | "written" | undefined) ??
      classifyQuestionFormat(sanitized as ClassifiableQuestion)
  };
};

const loadQuestionsPage = async (
  query: z.infer<typeof querySchema>,
  plan: string,
  resumeOwnerId?: string
) => {
  const key = `questions:v2:${plan}:${JSON.stringify(query)}`;
  const fetchPage = async () => {
    const { data, error, count, meta } = await listQuestions({
      ...query,
      resumeOwnerId,
      includeExpectedAnswer: plan !== "free"
    });
    if (error) throw new ApiError(500, "Failed to load questions", error);
    const rows = data ?? [];
    return {
      questions: rows.map((question) => hideAnswerForFreeUser(question, plan)),
      nextCursor: query.cursor + rows.length < count ? query.cursor + query.limit : null,
      total: count,
      meta
    };
  };
  if (resumeOwnerId) return fetchPage();
  const cached = await cache.getJson<Record<string, unknown>>(key);
  if (cached) return cached;

  return withSingleFlight(key, async () => {
    const again = await cache.getJson<Record<string, unknown>>(key);
    if (again) return again;

    const response = await fetchPage();
    await cache.setJson(key, response, QUESTION_CACHE_TTL_SECONDS);
    return response;
  });
};

const loadEditionCached = async () => {
  const year = new Date().getUTCFullYear();
  const key = `questions:edition:${year}`;
  const cached = await cache.getJson<{ edition: Awaited<ReturnType<typeof getEditionStatus>> }>(key);
  if (cached) return cached;

  return withSingleFlight(key, async () => {
    const status = await getEditionStatus(year);
    const payload = { edition: status };
    await cache.setJson(key, payload, QUESTION_CACHE_TTL_SECONDS);
    return payload;
  });
};

const loadTopicsCached = async () => {
  const key = "questions:v2:topics";
  const cached = await cache.getJson<{ topics: Awaited<ReturnType<typeof getTopicOptions>> }>(key);
  if (cached) return cached;

  return withSingleFlight(key, async () => {
    const topics = await getTopicOptions();
    const payload = { topics };
    await cache.setJson(key, payload, QUESTION_CACHE_TTL_SECONDS);
    return payload;
  });
};

export const warmQuestionCaches = () => {
  void Promise.allSettled([
    loadEditionCached(),
    loadTopicsCached(),
    loadQuestionsPage(querySchema.parse({ limit: 20, cursor: 0 }), "free"),
    loadQuestionsPage(querySchema.parse({ limit: 20, cursor: 0, section: "coding" }), "free"),
    loadQuestionsPage(querySchema.parse({ limit: 20, cursor: 0, section: "written" }), "free"),
    loadQuestionsPage(querySchema.parse({ limit: 20, cursor: 0 }), "pro"),
    loadQuestionsPage(querySchema.parse({ limit: 20, cursor: 0, section: "coding" }), "pro"),
    loadQuestionsPage(querySchema.parse({ limit: 20, cursor: 0, section: "written" }), "pro")
  ]);
};

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const query = querySchema.parse(req.query);
    res.set("Cache-Control", "private, no-store");
    const response = await loadQuestionsPage(
      query,
      user.profile.plan,
      query.scope === "resume" ? user.id : undefined
    );
    return res.json(response);
  })
);

router.get(
  "/edition",
  asyncHandler(async (_req, res) => {
    const payload = await loadEditionCached();
    return res.json(payload);
  })
);

router.post(
  "/refresh-edition",
  asyncHandler(async (_req, _res) => {
    // No admin role exists yet; annual refreshes run via the scheduled worker job only.
    throw new ApiError(403, "Question bank refresh is disabled for user accounts");
  })
);

router.get(
  "/topics",
  asyncHandler(async (_req, res) => {
    const payload = await loadTopicsCached();
    return res.json(payload);
  })
);

router.get(
  "/daily",
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const { data, error } = await getDailyQuestions();
    if (error) throw new ApiError(500, "Failed to load daily questions", error);
    return res.json({
      questions: (data ?? []).map((question) => hideAnswerForFreeUser(question, user.profile.plan))
    });
  })
);

router.get(
  "/review",
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const { data: dueSkills, error: skillError } = await supabase
      .from("user_skills")
      .select("topic")
      .eq("user_id", user.id)
      .lte("next_review_at", new Date().toISOString())
      .limit(10);
    if (skillError) throw new ApiError(500, "Failed to load review topics", skillError);

    const topics = (dueSkills ?? []).map((skill) => skill.topic);
    if (!topics.length) return res.json({ questions: [] });

    const { data, error } = await supabase
      .from("questions")
      .select(
        "id, category_id, title, body, difficulty, tags, company_tags, estimated_minutes, avg_score, attempt_count, hint, is_premium, created_at, expected_answer, categories(name, slug, color, icon)"
      )
      .eq("is_published", true)
      .overlaps("tags", topics)
      .limit(10);
    if (error) throw new ApiError(500, "Failed to load review questions", error);
    return res.json({
      questions: (data ?? []).map((question) => hideAnswerForFreeUser(question, user.profile.plan))
    });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    res.set("Cache-Control", "private, no-store");
    const id = z.string().uuid().parse(req.params.id);
    const { data, error } = await getQuestionById(id, user.id);
    if (error || !data) throw new ApiError(404, "Question not found", error);
    assertQuestionAccessAllowed(user.profile, data as { is_premium?: boolean | null });
    return res.json({ question: hideAnswerForFreeUser(data, user.profile.plan) });
  })
);

export default router;
