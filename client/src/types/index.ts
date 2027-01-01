import type { Session } from "@supabase/supabase-js";

export type Difficulty = "easy" | "medium" | "hard";
export type SessionMode = "practice" | "mock" | "voice" | "code" | "timed_challenge";
export type MockStrictness = "friendly" | "standard" | "ruthless";
export type MockPhase = "intro" | "core_grilling" | "pushback" | "closing";
export type HiringVerdict = "Hire" | "Lean Hire" | "No Hire";

export interface QuestionComparison {
  questionTitle: string;
  whatYouSaid: string;
  topPercentAnswer: string;
  score: number | null;
}

export interface MockScorecard {
  verdict: HiringVerdict;
  overallSummary: string;
  rubricAverages?: Record<string, number>;
  redFlags: string[];
  strengths: string[];
  improvements: string[];
  questionComparisons: QuestionComparison[];
  generatedAt: string;
  modelUsed: string;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  plan: "free" | "pro" | "enterprise";
  razorpay_subscription_id?: string | null;
  paid_until?: string | null;
  billing_past_due?: boolean | null;
  streak_days: number;
  onboarding_complete: boolean;
  target_companies?: string[] | null;
  target_role?: string | null;
  timezone?: string | null;
  mock_report_emails_enabled: boolean;
  spaced_repetition_reminders_enabled?: boolean;
  leaderboard_opt_in?: boolean;
  leaderboard_display_name?: string | null;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  icon?: string;
  color?: string;
}

export interface Question {
  id: string;
  title: string;
  body: string | null;
  expected_answer?: string;
  difficulty: Difficulty;
  format?: "coding" | "written";
  tags: string[] | null;
  company_tags: string[] | null;
  avg_score: number | null;
  attempt_count: number | null;
  hint: string | null;
  is_premium: boolean | null;
  categories?: Category;
}

export interface Evaluation {
  id: string;
  session_question_id: string;
  score: number | null;
  status: "completed" | "failed";
  rubric_breakdown: Record<string, number>;
  strengths: string;
  gaps: string;
  suggestions: string[];
  model_answer_hint: string | null;
  semantic_similarity: number | null;
}

export interface SessionQuestion {
  id: string;
  session_id: string;
  question_id: string;
  user_answer: string | null;
  voice_transcript: string | null;
  code_answer: string | null;
  time_spent_secs: number | null;
  hints_used: number | null;
  order_index: number;
  submitted_at: string | null;
  questions?: Question;
  evaluations?: Evaluation[];
}

export interface PracticeSession {
  id: string;
  mode: SessionMode;
  status: "active" | "completed" | "abandoned";
  overall_score: number | null;
  started_at: string;
  completed_at: string | null;
  question_count: number;
  company_filter?: string | null;
  metadata?: Record<string, unknown> | null;
  categories?: Category;
  session_questions?: SessionQuestion[];
}

export interface AuthState {
  session: Session | null;
  profile: Profile | null;
}
