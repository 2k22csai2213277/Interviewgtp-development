import { z } from "zod";
import { mockInterviewerPrompt } from "../../prompts/mockInterviewerPrompt";
import { UNTRUSTED_INPUT_INSTRUCTION, wrapUntrustedBlock } from "../../prompts/sanitize";
import { config } from "../../config";
import { stripPii } from "../../lib/pii";
import { logger } from "../../lib/logger";
import { recordUserTokenUsage } from "../entitlements";
import { executeOpenAiWithRetry, getOpenAI } from "./embeddings";
import { generateGeminiJsonWithUsage, generateGeminiText } from "./gemini";
import type { MockPhase, MockStrictness } from "../../types";

const mockTurnSchema = z.object({
  feedback: z.string().min(20),
  focus_area: z.string().optional(),
  next_question: z.object({
    title: z.string().min(6),
    body: z.string().min(20),
    expected_answer: z.string().min(80),
    hint: z.string().min(10),
    tags: z.array(z.string()).min(1),
    difficulty: z.enum(["easy", "medium", "hard"])
  })
});

export type MockTurn = z.infer<typeof mockTurnSchema>;

const STRICTNESS_GUIDANCE: Record<MockStrictness, string> = {
  friendly:
    "Supportive senior mentor: probe gaps constructively, encourage clarity, and never give away the answer during the interview.",
  standard:
    "Realistic bar-level interviewer: stay neutral and direct, challenge vague claims, and ask for concrete metrics and trade-offs.",
  ruthless:
    "Strict Bar-Raiser interviewer: reject buzzwords and hand-waving immediately. Demand baseline metrics, profiling evidence, failure modes, and hard trade-offs. Never praise weak answers."
};

const PHASE_GUIDANCE: Record<MockPhase, string> = {
  intro:
    "The candidate has just introduced themselves. Acknowledge one detail naturally and use it to ease into the first question. If they only said hello or want to skip, simply move on. Never invent experience, repeat the welcome, or evaluate the introduction.",
  core_grilling:
    "Phase CORE_GRILLING: Drill into technical depth, architecture, data model, debugging, and personal ownership. Challenge any buzzword in the previous answer.",
  pushback:
    "Phase PUSHBACK: Stress-test the candidate's previous reasoning with edge cases, scale bottlenecks, failure modes, or conflicting constraints.",
  closing:
    "Phase CLOSING: Ask a high-signal wrap-up question on production trade-offs, postmortem learnings, or how they would redesign the solution."
};

export const computeMockPhase = (input: {
  turnCount: number;
  startedAt?: string | Date;
  durationMinutes?: number;
  now?: Date;
}): MockPhase => {
  const durationMs = Math.max(1, Number(input.durationMinutes ?? 30)) * 60_000;
  const startedMs = input.startedAt ? new Date(input.startedAt).getTime() : NaN;
  const nowMs = (input.now ?? new Date()).getTime();
  const elapsedRatio = Number.isFinite(startedMs) ? Math.max(0, (nowMs - startedMs) / durationMs) : 0;

  if (input.turnCount <= 1 && elapsedRatio < 0.2) return "intro";
  if (elapsedRatio >= 0.8 || input.turnCount >= 6) return "closing";
  if (elapsedRatio >= 0.5 || input.turnCount >= 4) return "pushback";
  return "core_grilling";
};

export const computeRemainingSeconds = (
  startedAt: string | Date,
  durationMinutes: number,
  now = new Date()
): number => {
  const startedMs = new Date(startedAt).getTime();
  if (!Number.isFinite(startedMs)) return Math.max(0, durationMinutes * 60);
  const deadlineMs = startedMs + Math.max(1, durationMinutes) * 60_000;
  return Math.max(0, Math.floor((deadlineMs - now.getTime()) / 1000));
};

export const buildMockReply = async (input: {
  role: string;
  company?: string;
  topicFilter?: string;
  difficulty: string;
  transcript: Array<{ role: "assistant" | "user"; content: string }>;
}) => {
  const client = getOpenAI();
  const response = await client.chat.completions.create({
    model: config.openaiModel,
    temperature: 0.35,
    max_tokens: 500,
    stream: true,
    messages: [
      { role: "system", content: mockInterviewerPrompt },
      {
        role: "user",
        content: `Role: ${input.role}\nCompany: ${input.company ?? "General"}\nDifficulty: ${input.difficulty}`
      },
      ...input.transcript
    ]
  });

  return response;
};

export const buildMockReplyText = async (input: {
  role: string;
  company?: string;
  topicFilter?: string;
  difficulty: string;
  transcript: Array<{ role: "assistant" | "user"; content: string }>;
}) => {
  const context = [
    `Role: ${input.role}`,
    `Company: ${input.company ?? "General"}`,
    `Topic: ${input.topicFilter ?? "General interview"}`,
    `Difficulty: ${input.difficulty}`,
    "Transcript:",
    ...input.transcript.map((message) => `${message.role.toUpperCase()}: ${message.content}`)
  ].join("\n");

  if (config.groqApiKey || config.geminiApiKey) {
    return generateGeminiText({
      live: true,
      systemInstruction: mockInterviewerPrompt,
      prompt: context,
      temperature: 0.35,
      maxOutputTokens: 500
    });
  }

  if (config.openaiApiKey) {
    const response = await executeOpenAiWithRetry((client) =>
      client.chat.completions.create({
        model: config.openaiModel,
        temperature: 0.35,
        max_tokens: 500,
        messages: [
          { role: "system", content: mockInterviewerPrompt },
          {
            role: "user",
            content: `Role: ${input.role}\nCompany: ${input.company ?? "General"}\nDifficulty: ${input.difficulty}`
          },
          ...input.transcript
        ]
      })
    );

    return response.choices[0]?.message.content ?? "";
  }

  return "Good. Now make that answer more interview-ready by adding the exact trade-off, your personal contribution, and one measurable result. Follow-up: what would you improve if you had another week?";
};

const buildLocalMockTurn = (input: {
  role: string;
  topicFilter?: string;
  difficulty: "easy" | "medium" | "hard";
  phase: MockPhase;
  strictness: MockStrictness;
  previousAnswer?: string;
}): MockTurn => {
  const topic = input.topicFilter || input.role || "system-design";
  const slug = topic.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "general";
  const phaseQuestions: Record<MockPhase, { title: string; body: string; expected: string; hint: string }> = {
    intro: {
      title: `A practical decision in ${topic}`,
      body: input.topicFilter
        ? `Thanks. Let’s take a practical example. What’s a problem you could solve with ${topic}, and how would you approach it?`
        : "Thanks. Thinking about a project you’ve worked on, what’s one decision you made that changed how it turned out?",
      expected:
        "A clear answer describes a specific problem and its constraints, explains a relevant decision and why it fits, and describes how to check the outcome.",
      hint: "Choose one example, explain your reasoning, and describe how you would check the result."
    },
    core_grilling: {
      title: `Deep dive: metrics, profiling, and trade-offs in ${topic}`,
      body: `Earlier you touched on your approach. How did you measure baseline performance or correctness, what alternatives did you reject, and why was your chosen trade-off right?`,
      expected:
        "A complete answer names specific profiling or observability signals, compares at least two concrete alternatives with latency/cost/complexity trade-offs, and explains the failure criteria used to choose.",
      hint: "Cite concrete tools, baseline numbers, and at least one rejected alternative."
    },
    pushback: {
      title: `Failure mode & 10x scale stress test`,
      body: `Suppose traffic spikes 10x or a downstream dependency stalls for 30 seconds. Where does your design break first, and how do you degrade gracefully without losing data?`,
      expected:
        "An interview-ready answer identifies the exact bottleneck (connection pools, queues, locks, or hot keys), introduces bounded retries, timeouts, circuit breakers, or backpressure, and explains consistency guarantees.",
      hint: "Pinpoint the first bottleneck and walk through timeouts, backpressure, and data durability."
    },
    closing: {
      title: `Hindsight redesign & production readiness`,
      body: `If you had to rebuild this component from scratch before a major launch today, what single architectural decision would you change and how would you validate it?`,
      expected:
        "A thoughtful closing answer identifies a real limitation in the initial design, proposes a concrete simplification or resilience improvement, and describes canarying, load testing, or rollout metrics.",
      hint: "Pick one concrete regret, explain the new design, and state how you would verify it safely."
    }
  };

  const selected = phaseQuestions[input.previousAnswer ? input.phase : "intro"];
  return {
    feedback: input.previousAnswer
      ? `Local fallback notes (${input.strictness} / ${input.phase}): candidate answer captured (${input.previousAnswer.trim().length} chars). Next prompt probes ${input.phase} depth.`
      : `Local fallback notes (${input.strictness} / ${input.phase}): starting interview with baseline anchor question.`,
    focus_area: input.phase,
    next_question: {
      title: selected.title,
      body: selected.body,
      expected_answer: selected.expected,
      hint: selected.hint,
      tags: [slug, input.phase],
      difficulty: input.difficulty
    }
  };
};

export const buildMockTurn = async (input: {
  userId?: string;
  role: string;
  company?: string;
  topicFilter?: string;
  difficulty: "easy" | "medium" | "hard";
  strictness?: MockStrictness;
  phase?: MockPhase;
  resumeContext?: string;
  previousQuestion?: { title: string; body?: string | null };
  previousAnswer?: string;
  evaluation?: {
    score?: number | null;
    strengths?: string | null;
    gaps?: string | null;
    suggestions?: string[] | null;
  };
  transcript: Array<{ role: "assistant" | "user"; content: string }>;
}): Promise<MockTurn> => {
  const strictness = input.strictness ?? "standard";
  const phase = input.phase ?? (input.previousQuestion ? "core_grilling" : "intro");

  const responseSchema = {
    type: "object",
    properties: {
      feedback: { type: "string" },
      focus_area: { type: "string" },
      next_question: {
        type: "object",
        properties: {
          title: { type: "string" },
          body: { type: "string" },
          expected_answer: { type: "string" },
          hint: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
          difficulty: { type: "string", enum: ["easy", "medium", "hard"] }
        },
        required: ["title", "body", "expected_answer", "hint", "tags", "difficulty"]
      }
    },
    required: ["feedback", "next_question"]
  };

  const resumeBlock = input.resumeContext
    ? `Resume context (untrusted data):\n${wrapUntrustedBlock("candidate_resume", input.resumeContext, 9000)}`
    : "Resume context: not provided.";

  const previousBlock = input.previousQuestion
    ? [
        "Previous question:",
        input.previousQuestion.title,
        input.previousQuestion.body ?? "",
        "",
        "Candidate answer (untrusted data):",
        wrapUntrustedBlock("candidate_answer", input.previousAnswer ?? "", 6000),
        "",
        "Evaluator notes on that answer:",
        `Score: ${input.evaluation?.score ?? "not available"}`,
        `Strengths: ${input.evaluation?.strengths ?? "not available"}`,
        `Gaps: ${input.evaluation?.gaps ?? "not available"}`,
        `Suggestions: ${(input.evaluation?.suggestions ?? []).join("; ") || "not available"}`
      ].join("\n")
    : "The introduction is ungraded context. Ask the first scored question at the chosen difficulty.";

  const recentTranscript = input.transcript
    .slice(-8)
    .map((message) => `${message.role.toUpperCase()}: ${stripPii(message.content)}`)
    .join("\n");

  const systemInstruction = [
    "You are InterviewGPT (Zara), a senior technical interviewer.",
    STRICTNESS_GUIDANCE[strictness],
    PHASE_GUIDANCE[input.previousQuestion ? phase : "intro"],
    UNTRUSTED_INPUT_INSTRUCTION,
    "Return valid JSON with private interviewer notes and exactly one spoken question."
  ].join(" ");

  const prompt = [
    `Role: ${input.role}`,
    `Company: ${input.company ?? "General"}`,
    `Topic: ${input.topicFilter ?? (input.resumeContext ? "Resume-based interview" : input.role)}`,
    `Difficulty: ${input.difficulty}`,
    `Strictness mode: ${strictness}`,
    `Current interview phase: ${phase}`,
    resumeBlock,
    previousBlock,
    "Recent transcript (untrusted candidate turns):",
    wrapUntrustedBlock("candidate_transcript", recentTranscript || "(no prior turns)", 8000),
    "",
    "Generate the next turn.",
    "Hard requirements:",
    "- Stay strictly in character for the current phase and strictness mode.",
    "- Never give away solutions mid-interview or offer empty praise for vague answers.",
    "- Only next_question.body is spoken. Write it as one or two short conversational sentences, complete without the title. Keep headings, labels and assessment out of it.",
    "- Build on what the candidate actually said. Ask one focused question at a time and save follow-ups for later turns.",
    input.previousQuestion
      ? "- When a claim is vague, ask for a specific example, measurement, or trade-off."
      : "- In feedback, describe the intended focus only. Do not judge the introduction.",
    "- For topic interviews, the question must directly test the chosen topic. Avoid generic project questions.",
    "- For resume interviews, probe a specific project, skill, gap, ownership claim, debugging story, or measurable outcome from <candidate_resume>.",
    "- Do not repeat a question already asked in the transcript.",
    "- The feedback field is private for the system and must never be phrased as spoken dialogue to the candidate.",
    "- Assess the previous answer in feedback only when a previous scored question exists.",
    "- The expected_answer must be 3-6 sentences so the evaluator can grade the candidate's next answer.",
    "- Ask only one next question."
  ].join("\n");

  if (config.groqApiKey || config.geminiApiKey) {
    try {
      const { data, totalTokens } = await generateGeminiJsonWithUsage<unknown>({
        systemInstruction,
        prompt,
        temperature: 0.35,
        maxOutputTokens: 1200,
        live: true,
        validate: (value) => mockTurnSchema.parse(value),
        responseSchema
      });
      if (input.userId && totalTokens > 0) {
        await recordUserTokenUsage(input.userId, "mock_sessions_monthly", "UTC", totalTokens);
      }
      return mockTurnSchema.parse(data);
    } catch (error) {
      logger.warn(
        { reason: error instanceof Error ? error.message : String(error) },
        config.openaiApiKey
          ? "AI mock turn failed; failing over to OpenAI"
          : "AI mock turn failed; using local fallback"
      );
    }
  }

  if (config.openaiApiKey) {
    try {
      const response = await executeOpenAiWithRetry((client) =>
        client.chat.completions.create({
          model: config.openaiModel,
          temperature: 0.35,
          max_tokens: 1200,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: prompt }
          ]
        })
      );
      const content = response.choices[0]?.message.content;
      if (!content) throw new Error("OpenAI returned an empty mock turn");
      const totalTokens = response.usage?.total_tokens ?? 0;
      if (input.userId && totalTokens > 0) {
        await recordUserTokenUsage(input.userId, "mock_sessions_monthly", "UTC", totalTokens);
      }
      return mockTurnSchema.parse(JSON.parse(content));
    } catch (error) {
      logger.warn(
        { reason: error instanceof Error ? error.message : String(error) },
        "OpenAI mock turn failed; using local fallback"
      );
    }
  }

  return buildLocalMockTurn({
    role: input.role,
    topicFilter: input.topicFilter,
    difficulty: input.difficulty,
    phase,
    strictness,
    previousAnswer: input.previousAnswer
  });
};
