export type Plan = "free" | "pro" | "enterprise";
export type Difficulty = "easy" | "medium" | "hard";
export type SessionMode = "practice" | "mock" | "voice" | "code" | "timed_challenge";
export type SessionStatus = "active" | "completed" | "abandoned";
export type MockStrictness = "friendly" | "standard" | "ruthless";
export type MockPhase = "intro" | "core_grilling" | "pushback" | "closing";
export type HiringVerdict = "Hire" | "Lean Hire" | "No Hire";

export interface RubricBreakdown {
  correctness: number;
  depth: number;
  examples: number;
  clarity: number;
}

export interface EvaluationPayload {
  score: number | null;
  status: "completed" | "failed";
  rubric_breakdown: Partial<RubricBreakdown>;
  strengths: string;
  gaps: string;
  suggestions: string[];
  model_answer_hint?: string | null;
  semantic_similarity?: number | null;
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
