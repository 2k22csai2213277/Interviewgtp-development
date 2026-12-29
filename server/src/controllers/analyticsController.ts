import { z } from "zod";
import { ApiError, asyncHandler } from "../middleware/errorHandler";
import { requireUser } from "../middleware/authMiddleware";
import { cache } from "../services/redis/cache";
import { supabase } from "../services/supabase/client";

const ANALYTICS_CACHE_TTL_SECONDS = 120;

interface CompletedSessionRow {
  id: string;
  mode: string;
  overall_score: number | null;
  completed_at: string | null;
  started_at: string;
}

interface CompletedEvaluationRow {
  score: number | null;
  created_at: string;
}

interface SkillRow {
  id: string;
  topic: string;
  mastery_score: number;
  attempts: number;
  next_review_at: string;
  [key: string]: unknown;
}

interface UserAnalyticsBundle {
  sessions: CompletedSessionRow[];
  evaluations: CompletedEvaluationRow[];
  skills: SkillRow[];
}

const inflightBundles = new Map<string, Promise<UserAnalyticsBundle>>();
let inflightLeaderboard: Promise<
  Array<{ userId: string; name: string; avgScore: number; totalPoints: number; sessions: number }>
> | null = null;

const getUserAnalyticsBundle = async (userId: string): Promise<UserAnalyticsBundle> => {
  const key = `analytics:bundle:${userId}`;
  const cached = await cache.getJson<UserAnalyticsBundle>(key);
  if (cached) return cached;

  const existing = inflightBundles.get(key);
  if (existing) return existing;

  const pending = (async () => {
    const again = await cache.getJson<UserAnalyticsBundle>(key);
    if (again) return again;

    const [sessionsRes, evaluationsRes, skillsRes] = await Promise.all([
      supabase
        .from("sessions")
        .select("id, mode, overall_score, completed_at, started_at")
        .eq("user_id", userId)
        .eq("status", "completed")
        .order("completed_at", { ascending: false })
        .limit(200),
      supabase
        .from("evaluations")
        .select("score, created_at")
        .eq("user_id", userId)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("user_skills")
        .select("*")
        .eq("user_id", userId)
        .gt("attempts", 0)
        .order("mastery_score", { ascending: false })
    ]);

    if (sessionsRes.error) throw new ApiError(500, "Failed to load completed sessions", sessionsRes.error);
    if (evaluationsRes.error) throw new ApiError(500, "Failed to load evaluations", evaluationsRes.error);
    if (skillsRes.error) throw new ApiError(500, "Failed to load skills", skillsRes.error);

    const bundle: UserAnalyticsBundle = {
      sessions: (sessionsRes.data ?? []) as CompletedSessionRow[],
      evaluations: (evaluationsRes.data ?? []) as CompletedEvaluationRow[],
      skills: (skillsRes.data ?? []) as SkillRow[]
    };
    await cache.setJson(key, bundle, ANALYTICS_CACHE_TTL_SECONDS);
    return bundle;
  })().finally(() => {
    inflightBundles.delete(key);
  });

  inflightBundles.set(key, pending);
  return pending;
};

export const analyticsSummary = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const { sessions, evaluations, skills } = await getUserAnalyticsBundle(user.id);

  const scores = evaluations
    .filter((row) => row.score !== null && row.score !== undefined)
    .map((row) => Number(row.score))
    .filter(Number.isFinite);
  const avgScore = scores.length
    ? Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1))
    : 0;
  const bestTopic = skills[0]?.topic ?? "No topics yet";
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 7);
  const answeredThisWeek = evaluations.filter(
    (evaluation) =>
      evaluation.score !== null &&
      evaluation.score !== undefined &&
      new Date(evaluation.created_at).getTime() >= weekStart.getTime()
  ).length;

  return res.json({
    summary: {
      streak: user.profile.streak_days ?? 0,
      totalSessions: sessions.length,
      avgScore,
      evaluatedAnswersCount: scores.length,
      bestTopic,
      questionsAnsweredThisWeek: answeredThisWeek
    }
  });
});

export const analyticsSkills = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const { skills } = await getUserAnalyticsBundle(user.id);
  return res.json({ skills });
});

export const analyticsScores = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const range = z.enum(["7d", "30d", "all"]).default("30d").parse(req.query.range);
  const { sessions } = await getUserAnalyticsBundle(user.id);

  let cutoffMs: number | null = null;
  if (range !== "all") {
    const days = range === "7d" ? 7 : 30;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    cutoffMs = cutoff.getTime();
  }

  const filtered = sessions
    .filter((row) => {
      if (row.overall_score === null || row.overall_score === undefined) return false;
      if (cutoffMs === null) return true;
      const timestamp = new Date(row.completed_at ?? row.started_at).getTime();
      return timestamp >= cutoffMs;
    })
    .slice(0, 60)
    .reverse();

  return res.json({ scores: filtered });
});

export const weakAreas = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const { skills } = await getUserAnalyticsBundle(user.id);
  const sorted = [...skills]
    .sort((a, b) => Number(a.mastery_score ?? 0) - Number(b.mastery_score ?? 0))
    .slice(0, 5);
  return res.json({ weakAreas: sorted });
});

export const analyticsActivity = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const { evaluations } = await getUserAnalyticsBundle(user.id);
  const since = new Date();
  since.setDate(since.getDate() - 364);
  const sinceMs = since.getTime();

  const counts = new Map<string, number>();
  for (const row of evaluations) {
    const createdMs = new Date(row.created_at).getTime();
    if (createdMs < sinceMs) continue;
    const day = new Date(createdMs).toISOString().slice(0, 10);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  const activity = Array.from(counts.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return res.json({ activity });
});

export const analyticsLeaderboard = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const cacheKey = "analytics:leaderboard";
  let rows =
    await cache.getJson<
      Array<{ userId: string; name: string; avgScore: number; totalPoints: number; sessions: number }>
    >(cacheKey);

  if (!rows) {
    if (!inflightLeaderboard) {
      inflightLeaderboard = (async () => {
        const weekStart = new Date();
        weekStart.setDate(weekStart.getDate() - 7);

        const { data: sessions, error: sessionsError } = await supabase
          .from("sessions")
          .select("user_id, overall_score, completed_at")
          .eq("status", "completed")
          .not("overall_score", "is", null)
          .gte("completed_at", weekStart.toISOString())
          .order("completed_at", { ascending: false })
          .limit(2000);

        if (sessionsError) throw new ApiError(500, "Failed to load leaderboard sessions", sessionsError);

        const activeUserIds = Array.from(new Set((sessions ?? []).map((row) => row.user_id).filter(Boolean)));
        let profileMap = new Map<string, string>();

        if (activeUserIds.length > 0) {
          const { data: profiles, error: profilesError } = await supabase
            .from("profiles")
            .select("id, leaderboard_opt_in, leaderboard_display_name")
            .in("id", activeUserIds);

          if (profilesError) throw new ApiError(500, "Failed to load leaderboard profiles", profilesError);

          profileMap = new Map(
            (profiles ?? []).map((p) => {
              const optedIn = Boolean((p as { leaderboard_opt_in?: boolean | null }).leaderboard_opt_in);
              const rawName = (p as { leaderboard_display_name?: string | null }).leaderboard_display_name;
              const trimmed = typeof rawName === "string" ? rawName.trim().replace(/\s+/g, " ") : "";
              const safeName = optedIn && trimmed && !trimmed.includes("@") ? trimmed : "Anonymous candidate";
              return [p.id, safeName];
            })
          );
        }

        const aggregates = new Map<string, { scoreSum: number; sessions: number }>();
        for (const row of sessions ?? []) {
          const score = Number(row.overall_score);
          if (!Number.isFinite(score)) continue;
          const current = aggregates.get(row.user_id) ?? { scoreSum: 0, sessions: 0 };
          current.scoreSum += score;
          current.sessions += 1;
          aggregates.set(row.user_id, current);
        }

        const computed = Array.from(aggregates.entries())
          .map(([userId, stats]) => ({
            userId,
            name: profileMap.get(userId) ?? "Anonymous candidate",
            avgScore: Number((stats.scoreSum / stats.sessions).toFixed(1)),
            totalPoints: Math.round(stats.scoreSum),
            sessions: stats.sessions
          }))
          .sort((a, b) => b.totalPoints - a.totalPoints || b.avgScore - a.avgScore)
          .slice(0, 20);

        await cache.setJson(cacheKey, computed, ANALYTICS_CACHE_TTL_SECONDS);
        return computed;
      })().finally(() => {
        inflightLeaderboard = null;
      });
    }
    rows = await inflightLeaderboard;
  }

  return res.json({
    entries: rows.map((entry) => ({
      ...entry,
      isCurrentUser: entry.userId === user.id
    }))
  });
});

const DUE_REVIEWS_CACHE_TTL_SECONDS = 30;

export const getDueReviews = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  const cacheKey = `analytics:due-reviews:${user.id}`;
  const cached = await cache.getJson<{ dueSkills: unknown[]; notifications: unknown[] }>(cacheKey);
  if (cached) return res.json(cached);

  const nowIso = new Date().toISOString();

  const [skillsRes, notifRes] = await Promise.all([
    supabase
      .from("user_skills")
      .select("id, topic, mastery_score, next_review_at")
      .eq("user_id", user.id)
      .lte("next_review_at", nowIso)
      .order("next_review_at", { ascending: true })
      .limit(10),
    supabase
      .from("notifications")
      .select("id, kind, title, body, metadata, read_at, created_at")
      .eq("user_id", user.id)
      .is("read_at", null)
      .order("created_at", { ascending: false })
      .limit(5)
  ]);

  const payload = {
    dueSkills: skillsRes.data ?? [],
    notifications: notifRes.data ?? []
  };
  await cache.setJson(cacheKey, payload, DUE_REVIEWS_CACHE_TTL_SECONDS);
  return res.json(payload);
});

export const markDueReviewsRead = asyncHandler(async (req, res) => {
  const user = requireUser(req);
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("read_at", null);
  cache.clearPrefix(`analytics:due-reviews:${user.id}`);
  return res.json({ ok: true });
});
