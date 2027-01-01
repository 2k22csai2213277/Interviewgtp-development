import { logger } from "../../lib/logger";
import { supabase } from "../supabase/client";

export interface AiUsageEventInput {
  userId?: string | null;
  provider: "groq" | "gemini" | "openai" | "local-test-stub";
  model: string;
  feature: string;
  status: "ok" | "error" | "rate_limited" | "timeout";
  isFallback?: boolean;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  durationMs: number;
  errorCode?: string | null;
}

// Conservative approximate USD rates per 1M tokens for operational budgeting (not invoice-exact).
const MODEL_COST_PER_1M_USD: Record<string, { input: number; output: number; blended: number }> = {
  "gpt-oss-120b": { input: 0.33, output: 0.71, blended: 0.52 },
  "gemini-2.5-flash": { input: 0.15, output: 0.6, blended: 0.3 },
  "gemini-2.0-flash": { input: 0.1, output: 0.4, blended: 0.2 },
  "gpt-4o-mini": { input: 0.15, output: 0.6, blended: 0.3 },
  "gpt-4o": { input: 2.5, output: 10.0, blended: 5.0 },
  "text-embedding-3-small": { input: 0.02, output: 0.02, blended: 0.02 }
};

export const estimateAiCostUsd = (input: {
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}): number => {
  const key = Object.keys(MODEL_COST_PER_1M_USD).find((k) =>
    input.model.toLowerCase().includes(k.toLowerCase())
  );
  const rate = key ? MODEL_COST_PER_1M_USD[key] : { input: 0.2, output: 0.8, blended: 0.4 };

  const inTok = Math.max(0, Math.floor(input.inputTokens ?? 0));
  const outTok = Math.max(0, Math.floor(input.outputTokens ?? 0));
  const totalTok = Math.max(0, Math.floor(input.totalTokens ?? inTok + outTok));

  if (inTok > 0 || outTok > 0) {
    return Number(((inTok * rate.input + outTok * rate.output) / 1_000_000).toFixed(6));
  }
  return Number(((totalTok * rate.blended) / 1_000_000).toFixed(6));
};

/**
 * Best-effort persistent writer for ai_usage_events. Never throws or blocks user requests.
 */
export const recordAiUsageEvent = async (input: AiUsageEventInput): Promise<void> => {
  const inTok = Math.max(0, Math.floor(input.inputTokens ?? 0));
  const outTok = Math.max(0, Math.floor(input.outputTokens ?? 0));
  const totalTok = Math.max(0, Math.floor(input.totalTokens ?? inTok + outTok));
  const cost = estimateAiCostUsd({
    model: input.model,
    inputTokens: inTok,
    outputTokens: outTok,
    totalTokens: totalTok
  });

  try {
    const { error } = await supabase.from("ai_usage_events").insert({
      user_id: input.userId ?? null,
      provider: input.provider,
      model: input.model,
      feature: input.feature,
      status: input.status,
      is_fallback: Boolean(input.isFallback),
      input_tokens: inTok,
      output_tokens: outTok,
      total_tokens: totalTok,
      estimated_cost_usd: cost,
      duration_ms: Math.max(0, Math.floor(input.durationMs)),
      error_code: input.errorCode ?? null
    });
    if (error && !/does not exist|PGRST205/i.test(error.message)) {
      logger.warn({ err: error.message, provider: input.provider }, "Failed to record ai_usage_events row");
    }
  } catch {
    // Telemetry must never break primary AI requests.
  }
};
