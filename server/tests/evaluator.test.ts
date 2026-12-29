import { describe, expect, it } from "vitest";
import {
  computeSkillReviewUpdate,
  computeStreakUpdate,
  scoreLocally,
  SEMANTIC_OFF_TOPIC_THRESHOLD
} from "../src/services/ai/evaluator";
import type { QuestionRow } from "../src/types";

const question = {
  id: "question-id",
  category_id: null,
  title: "Explain database indexes",
  body: null,
  expected_answer:
    "A database index is an auxiliary data structure that improves lookup performance by reducing the rows scanned. Common implementations include B-tree indexes for range and equality queries and hash indexes for equality lookups. Indexes speed reads but add write overhead and storage cost, so they should match actual query patterns.",
  rubric: {},
  difficulty: "medium",
  tags: ["database-indexes"],
  company_tags: [],
  estimated_minutes: 5,
  avg_score: 0,
  attempt_count: 0,
  hint: "Mention read speed, write overhead, and common index types.",
  model_answer_summary: "Indexes speed queries but trade off storage and write cost.",
  embedding: null,
  is_premium: false,
  is_published: true,
  created_at: "2026-01-01T00:00:00.000Z"
} satisfies QuestionRow;

describe("evaluator scoring helpers", () => {
  it("keeps the semantic off-topic threshold explicit", () => {
    expect(SEMANTIC_OFF_TOPIC_THRESHOLD).toBe(0.15);
  });

  it("scores a substantive local answer higher than a vague answer", () => {
    const strong = scoreLocally(
      question,
      "A database index is a B-tree or hash-like data structure that helps equality and range queries avoid scanning every row. It improves read lookup performance, but it costs extra storage and makes writes slower because inserts and updates must maintain the index. I would add indexes only for frequent query patterns and verify them with query plans."
    );
    const vague = scoreLocally(question, "It makes databases faster.");

    expect(strong.score).toBeGreaterThan(vague.score);
    expect(strong.rubric_breakdown.correctness).toBeGreaterThanOrEqual(vague.rubric_breakdown.correctness);
  });

  it("schedules high, passing, and low skill reviews with SM-2 style intervals", () => {
    const now = new Date("2026-05-20T00:00:00.000Z");

    expect(
      computeSkillReviewUpdate({
        oldMastery: 70,
        oldEase: 2.5,
        attempts: 3,
        correctStreak: 1,
        score: 85,
        now
      })
    ).toMatchObject({
      mastery_score: 74.5,
      attempts: 4,
      correct_streak: 2,
      ease_factor: 2.6,
      next_review_at: "2026-05-23T00:00:00.000Z"
    });

    expect(computeSkillReviewUpdate({ oldEase: 2.5, score: 65, now }).next_review_at).toBe(
      "2026-05-21T00:00:00.000Z"
    );

    expect(computeSkillReviewUpdate({ oldEase: 1.35, score: 45, now })).toMatchObject({
      correct_streak: 0,
      ease_factor: 1.3,
      next_review_at: "2026-05-20T04:00:00.000Z"
    });

    expect(computeSkillReviewUpdate({ attempts: 0, score: 90, now })).toMatchObject({
      mastery_score: 90,
      attempts: 1,
      correct_streak: 1
    });
  });

  it("updates daily practice streaks accurately", () => {
    const now = new Date("2026-12-13T10:00:00.000Z");
    expect(computeStreakUpdate({ currentStreak: 0, lastActiveDate: null, now })).toEqual({
      streak_days: 1,
      last_active_date: "2026-12-13"
    });
    expect(computeStreakUpdate({ currentStreak: 3, lastActiveDate: "2026-12-12", now })).toEqual({
      streak_days: 4,
      last_active_date: "2026-12-13"
    });
    expect(computeStreakUpdate({ currentStreak: 4, lastActiveDate: "2026-12-13", now })).toEqual({
      streak_days: 4,
      last_active_date: "2026-12-13"
    });
    expect(computeStreakUpdate({ currentStreak: 5, lastActiveDate: "2026-12-10", now })).toEqual({
      streak_days: 1,
      last_active_date: "2026-12-13"
    });
  });
});
