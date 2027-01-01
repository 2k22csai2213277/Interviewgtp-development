import { Router } from "express";
import { z } from "zod";
import {
  requireAdmin,
  requireAdminContext,
  requireMfaAal2,
  requirePermission
} from "../../middleware/adminAuthMiddleware";
import { authMiddleware } from "../../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../../middleware/errorHandler";
import { adminMutationLimiter, adminReadLimiter } from "../../middleware/rateLimiter";
import { isMissingRelationError } from "../../services/admin/adminHelpers";
import { writeAdminAuditLog } from "../../services/admin/auditLogger";
import { supabase } from "../../services/supabase/client";

const router = Router();

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  draft: ["review", "published", "archived"],
  review: ["draft", "published", "archived"],
  published: ["draft", "archived"],
  archived: ["draft"]
};

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  q: z.string().trim().max(120).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  categoryId: z.string().uuid().optional(),
  isPremium: z.enum(["true", "false"]).optional(),
  isPublished: z.enum(["true", "false"]).optional()
});

const createQuestionSchema = z.object({
  categoryId: z.string().uuid("Valid category required"),
  title: z.string().trim().min(5).max(200),
  body: z.string().trim().min(10).max(4000),
  expectedAnswer: z.string().trim().min(10).max(8000),
  difficulty: z.enum(["easy", "medium", "hard"]),
  companyTags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  hint: z.string().trim().max(1000).optional(),
  isPremium: z.boolean().default(false),
  editionYear: z.coerce.number().int().min(2024).max(2035).default(2026),
  reason: z.string().trim().min(5).max(500)
});

const updateQuestionSchema = createQuestionSchema.partial().extend({
  reason: z.string().trim().min(5).max(500)
});

const transitionSchema = z.object({
  toStatus: z.enum(["draft", "review", "published", "archived"]),
  reason: z.string().trim().min(5).max(500)
});

const DEFAULT_RUBRIC = {
  total_points: 100,
  criteria: [
    { name: "correctness", max_points: 40 },
    { name: "depth", max_points: 25 },
    { name: "examples", max_points: 20 },
    { name: "clarity", max_points: 15 }
  ]
};

router.get(
  "/categories",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("questions.read"),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabase
      .from("categories")
      .select("id, name, slug, type, display_order")
      .order("display_order", { ascending: true });
    if (error) throw new ApiError(500, "Failed to load categories", error);
    return res.json({ items: data ?? [] });
  })
);

router.get(
  "/",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("questions.read"),
  asyncHandler(async (req, res) => {
    const query = listSchema.parse(req.query);
    let builder = supabase
      .from("questions")
      .select(
        "id, category_id, title, difficulty, company_tags, tags, edition_year, is_premium, is_published, avg_score, attempt_count, created_at",
        { count: "exact" }
      )
      .eq("is_resume_question", false)
      .is("owner_user_id", null)
      .order("created_at", { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (query.difficulty) builder = builder.eq("difficulty", query.difficulty);
    if (query.categoryId) builder = builder.eq("category_id", query.categoryId);
    if (query.isPremium) builder = builder.eq("is_premium", query.isPremium === "true");
    if (query.isPublished) builder = builder.eq("is_published", query.isPublished === "true");
    if (query.q) {
      const safeQ = query.q.replace(/[%_,]/g, "");
      builder = builder.ilike("title", `%${safeQ}%`);
    }

    const { data, error, count } = await builder;
    if (error) throw new ApiError(500, "Failed to load questions", error);

    return res.json({
      items: data ?? [],
      total: count ?? 0,
      limit: query.limit,
      offset: query.offset
    });
  })
);

router.get(
  "/:id",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("questions.read"),
  asyncHandler(async (req, res) => {
    const questionId = z.string().uuid().parse(req.params.id);
    const { data, error } = await supabase
      .from("questions")
      .select(
        "id, category_id, title, body, expected_answer, rubric, difficulty, company_tags, tags, hint, edition_year, is_premium, is_published, avg_score, attempt_count, created_at"
      )
      .eq("is_resume_question", false)
      .is("owner_user_id", null)
      .eq("id", questionId)
      .maybeSingle();

    if (error) throw new ApiError(500, "Failed to load question", error);
    if (!data) throw new ApiError(404, "Question not found");

    const versionsRes = await supabase
      .from("question_versions")
      .select("id, version_number, change_summary, changed_by, created_at")
      .eq("question_id", questionId)
      .order("version_number", { ascending: false })
      .limit(20);

    return res.json({
      question: data,
      versions: versionsRes.error && isMissingRelationError(versionsRes.error) ? [] : (versionsRes.data ?? [])
    });
  })
);

router.post(
  "/",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("questions.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const body = createQuestionSchema.parse(req.body);

    const { data: created, error } = await supabase
      .from("questions")
      .insert({
        category_id: body.categoryId,
        title: body.title,
        body: body.body,
        expected_answer: body.expectedAnswer,
        rubric: DEFAULT_RUBRIC,
        difficulty: body.difficulty,
        company_tags: body.companyTags,
        tags: body.tags,
        hint: body.hint ?? null,
        is_premium: body.isPremium,
        is_published: false,
        edition_year: body.editionYear
      })
      .select("id, title, difficulty, is_published")
      .single();

    if (error) throw new ApiError(500, "Failed to create question", error);
    const qId = (created as { id: string }).id;

    // Best-effort version snapshot (works seamlessly once migration 022 is applied)
    await supabase
      .from("question_versions")
      .insert({
        question_id: qId,
        version_number: 1,
        snapshot: { title: body.title, difficulty: body.difficulty, is_published: false },
        change_summary: body.reason,
        changed_by: actor.userId
      })
      .then(
        () => undefined,
        () => undefined
      );

    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "question.create",
      targetResource: "questions",
      targetId: qId,
      reason: body.reason,
      previousValues: null,
      newValues: {
        title: body.title,
        difficulty: body.difficulty,
        isPremium: body.isPremium,
        isPublished: false
      },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.status(201).json({ ok: true, question: created });
  })
);

router.patch(
  "/:id",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("questions.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const questionId = z.string().uuid().parse(req.params.id);
    const body = updateQuestionSchema.parse(req.body);

    const { data: prev } = await supabase
      .from("questions")
      .select("id, title, difficulty, is_premium, is_published")
      .eq("is_resume_question", false)
      .is("owner_user_id", null)
      .eq("id", questionId)
      .maybeSingle();
    if (!prev) throw new ApiError(404, "Question not found");

    const patch: Record<string, unknown> = {};
    if (body.categoryId !== undefined) patch.category_id = body.categoryId;
    if (body.title !== undefined) patch.title = body.title;
    if (body.body !== undefined) patch.body = body.body;
    if (body.expectedAnswer !== undefined) patch.expected_answer = body.expectedAnswer;
    if (body.difficulty !== undefined) patch.difficulty = body.difficulty;
    if (body.companyTags !== undefined) patch.company_tags = body.companyTags;
    if (body.tags !== undefined) patch.tags = body.tags;
    if (body.hint !== undefined) patch.hint = body.hint;
    if (body.isPremium !== undefined) patch.is_premium = body.isPremium;
    if (body.editionYear !== undefined) patch.edition_year = body.editionYear;

    const { error } = await supabase
      .from("questions")
      .update(patch)
      .eq("is_resume_question", false)
      .is("owner_user_id", null)
      .eq("id", questionId);
    if (error) throw new ApiError(500, "Failed to update question", error);

    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "question.update",
      targetResource: "questions",
      targetId: questionId,
      reason: body.reason,
      previousValues: prev,
      newValues: { title: body.title, difficulty: body.difficulty, isPremium: body.isPremium },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, id: questionId });
  })
);

router.post(
  "/:id/transition",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("questions.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const questionId = z.string().uuid().parse(req.params.id);
    const body = transitionSchema.parse(req.body);

    const { data: prev } = await supabase
      .from("questions")
      .select("id, title, is_published")
      .eq("is_resume_question", false)
      .is("owner_user_id", null)
      .eq("id", questionId)
      .maybeSingle();
    if (!prev) throw new ApiError(404, "Question not found");

    const currentStatus = (prev as { is_published?: boolean }).is_published ? "published" : "draft";
    const allowed = ALLOWED_TRANSITIONS[currentStatus] ?? ["draft", "published", "archived"];
    if (!allowed.includes(body.toStatus)) {
      throw new ApiError(400, `Cannot transition question from ${currentStatus} to ${body.toStatus}.`);
    }

    const nextPublished = body.toStatus === "published";
    const { error } = await supabase
      .from("questions")
      .update({ is_published: nextPublished })
      .eq("is_resume_question", false)
      .is("owner_user_id", null)
      .eq("id", questionId);
    if (error) throw new ApiError(500, "Failed to transition question status", error);

    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "question.transition",
      targetResource: "questions",
      targetId: questionId,
      reason: body.reason,
      previousValues: { status: currentStatus, isPublished: !nextPublished },
      newValues: { status: body.toStatus, isPublished: nextPublished },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, id: questionId, status: body.toStatus, isPublished: nextPublished });
  })
);

export default router;
