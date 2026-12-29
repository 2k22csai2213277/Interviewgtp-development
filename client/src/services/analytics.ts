import { api } from "./api";

export interface Summary {
  streak: number;
  totalSessions: number;
  avgScore: number;
  evaluatedAnswersCount?: number;
  bestTopic: string;
  questionsAnsweredThisWeek: number;
}

export interface Skill {
  id: string;
  topic: string;
  mastery_score: number;
  attempts: number;
  next_review_at: string;
}

export interface ScorePoint {
  id: string;
  mode: string;
  overall_score: number;
  completed_at: string;
}

export interface ActivityDay {
  date: string;
  count: number;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  avgScore: number;
  totalPoints: number;
  sessions: number;
  isCurrentUser: boolean;
}

export const analyticsService = {
  async summary() {
    const { data } = await api.get<{ summary: Summary }>("/api/analytics/summary");
    return data.summary;
  },

  async skills() {
    const { data } = await api.get<{ skills: Skill[] }>("/api/analytics/skills");
    return data.skills;
  },

  async scores(range: "7d" | "30d" | "all" = "30d") {
    const { data } = await api.get<{ scores: ScorePoint[] }>("/api/analytics/scores", {
      params: { range }
    });
    return data.scores;
  },

  async weakAreas() {
    const { data } = await api.get<{ weakAreas: Skill[] }>("/api/analytics/weak-areas");
    return data.weakAreas;
  },

  async activity() {
    const { data } = await api.get<{ activity: ActivityDay[] }>("/api/analytics/activity");
    return data.activity;
  },

  async leaderboard() {
    const { data } = await api.get<{ entries: LeaderboardEntry[] }>("/api/analytics/leaderboard");
    return data.entries;
  },

  async dueReviews() {
    const { data } = await api.get<{
      dueSkills: Skill[];
      notifications: Array<{ id: string; title: string; body: string; created_at: string }>;
    }>("/api/analytics/due-reviews", { showToast: false });
    return data;
  },

  async markDueReviewsRead() {
    await api.post("/api/analytics/due-reviews/read", {}, { showToast: false });
  }
};
