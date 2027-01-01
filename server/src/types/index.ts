export type MockStrictness = "friendly" | "standard" | "ruthless";
export type MockPhase = "intro" | "core_grilling" | "pushback" | "closing";
export type HiringVerdict = "Hire" | "Lean Hire" | "No Hire";

export interface RubricBreakdown {
  correctness: number;
  depth: number;
  examples: number;
  clarity: number;
}

export interface QuestionComparison {
  questionTitle: string;
  whatYouSaid: string;
  topPercentAnswer: string;
  score: number | null;
}

export interface MockScorecard {
  verdict: HiringVerdict;
  overallSummary: string;
  rubricAverages: Partial<RubricBreakdown>;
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
  streak_days: number;
  last_active_date: string | null;
  stripe_customer_id: string | null;
  paid_until?: string | null;
  razorpay_subscription_id?: string | null;
  stripe_subscription_id: string | null;
  onboarding_complete: boolean;
  target_companies: string[] | null;
  target_role: string | null;
  experience_level: "fresher" | "junior" | "mid" | "senior" | null;
  timezone?: string | null;
  deletion_requested_at?: string | null;
  account_status?: "active" | "suspended" | "restricted" | null;
  account_status_reason?: string | null;
  account_status_updated_at?: string | null;
  last_seen_at?: string | null;
  mock_report_emails_enabled: boolean;
  spaced_repetition_reminders_enabled?: boolean;
  leaderboard_opt_in?: boolean;
  leaderboard_display_name?: string | null;
}

export interface AdminContext {
  userId: string;
  email: string;
  roleId: string;
  roleName: string;
  permissions: string[];
  isActive: boolean;
  requireMfa: boolean;
  aal: string | null;
  mfaVerified: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  accessToken: string;
  authMetadata: Record<string, unknown>;
  profile: Profile;
}

export interface QuestionRow {
  id: string;
  category_id: string | null;
  title: string;
  body: string | null;
  expected_answer: string;
  rubric: unknown;
  difficulty: "easy" | "medium" | "hard";
  tags: string[] | null;
  company_tags: string[] | null;
  estimated_minutes: number | null;
  avg_score: number | null;
  attempt_count: number | null;
  hint: string | null;
  model_answer_summary: string | null;
  embedding: number[] | string | null;
  is_premium: boolean | null;
  is_published: boolean | null;
  created_at: string;
}

export interface SessionQuestionRow {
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
}
