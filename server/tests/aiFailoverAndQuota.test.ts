import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  geminiShouldFail: true,
  openaiCalls: 0,
  refundCalls: [] as Array<Record<string, unknown>>,
  tokenUsageCalls: [] as Array<Record<string, unknown>>
}));

vi.mock("../src/services/ai/gemini", () => ({
  generateGeminiJsonWithUsage: vi.fn(async () => {
    if (state.geminiShouldFail) {
      throw new Error("Gemini HTTP 403: key blocked");
    }
    return { data: {}, totalTokens: 100 };
  }),
  generateGeminiText: vi.fn(async () => "gemini text")
}));

vi.mock("../src/services/ai/embeddings", () => ({
  cosineSimilarity: () => 0.9,
  parseVector: () => null,
  generateEmbedding: vi.fn(async () => []),
  getOpenAI: vi.fn(),
  executeOpenAiWithRetry: vi.fn(async () => {
    state.openaiCalls += 1;
    return {
      choices: [
        {
          message: {
            content: JSON.stringify({
              feedback: "Private note assessing candidate response quality and depth accurately.",
              focus_area: "core_grilling",
              next_question: {
                title: "How did you verify consistency under retries?",
                body: "Explain your idempotency strategy, failure modes, and how you measured duplicate prevention.",
                expected_answer:
                  "Use idempotency keys backed by a unique DB constraint, record processing state atomically, handle stale leases safely, and verify with concurrency tests.",
                hint: "Think about unique constraints and retry semantics.",
                tags: ["distributed-systems"],
                difficulty: "medium"
              }
            })
          }
        }
      ],
      usage: { total_tokens: 210 }
    };
  })
}));

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => {
      if (fn === "refund_usage_quota") state.refundCalls.push(params);
      if (fn === "record_user_token_usage") state.tokenUsageCalls.push(params);
      return { data: [{ current_count: 0 }], error: null };
    }),
    from: () => ({
      insert: () => ({ then: (cb: (v: { error: null }) => void) => cb({ error: null }) })
    })
  }
}));

describe("Phase 3: AI failover, token accounting, and mock quota refund", () => {
  beforeEach(() => {
    state.geminiShouldFail = true;
    state.openaiCalls = 0;
    state.refundCalls = [];
    state.tokenUsageCalls = [];
  });

  it("fails over from Gemini to OpenAI on buildMockTurn and records token usage", async () => {
    const { config } = await import("../src/config");
    const prevG = config.geminiApiKey;
    const prevO = config.openaiApiKey;
    config.geminiApiKey = "test-gemini-key";
    config.openaiApiKey = "test-openai-key";

    try {
      const { buildMockTurn } = await import("../src/services/ai/mockInterviewer");
      const turn = await buildMockTurn({
        userId: "user-123",
        role: "Backend Engineer",
        difficulty: "medium",
        phase: "core_grilling",
        transcript: []
      });

      expect(state.openaiCalls).toBe(1);
      expect(turn.next_question.title).toContain("consistency");
      expect(state.tokenUsageCalls).toEqual([
        expect.objectContaining({
          p_user_id: "user-123",
          p_metric: "mock_sessions_monthly",
          p_tokens: 210
        })
      ]);
    } finally {
      config.geminiApiKey = prevG;
      config.openaiApiKey = prevO;
    }
  });

  it("refunds monthly mock session quota via refund_usage_quota RPC", async () => {
    const { refundMockSessionQuota } = await import("../src/services/entitlements");
    await refundMockSessionQuota({
      id: "user-456",
      profile: { plan: "free", timezone: "UTC" } as never
    });

    expect(state.refundCalls).toEqual([
      expect.objectContaining({
        p_user_id: "user-456",
        p_metric: "mock_sessions_monthly"
      })
    ]);
  });
});
