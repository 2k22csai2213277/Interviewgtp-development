import { z } from "zod";
import { config } from "../../config";
import { logger } from "../../lib/logger";
import { DEFAULT_INTERVIEW_RUBRIC } from "../../lib/rubric";
import { generateGeminiJson } from "../ai/gemini";
import { supabase } from "./client";

const rubric = DEFAULT_INTERVIEW_RUBRIC;

export interface CuratedQuestionSeed {
  categorySlug: "dsa" | "system-design" | "frontend" | "database" | "behavioral" | "hr";
  title: string;
  body: string;
  expected_answer: string;
  difficulty: "easy" | "medium" | "hard";
  tags: string[];
  company_tags: string[];
  estimated_minutes: number;
  hint: string;
  model_answer_summary: string;
  is_premium: boolean;
}

export const editionTagForYear = (year: number) => `edition-${year}`;

export const buildOriginalCuratedBank = (year: number): CuratedQuestionSeed[] => [
  {
    categorySlug: "dsa",
    title: "Time-Windowed Rate Limiter Sliding Log",
    body: "Implement an in-memory per-user rate limiter allowing at most K requests in any rolling W-second window. Discuss memory cleanup for inactive users and concurrency safety.",
    expected_answer:
      "Use a per-key deque (or ring buffer) storing request timestamps in monotonic order. On each allow(userId, now) call, evict timestamps <= now - W from the front; if the deque size < K, push now and allow, otherwise reject. Time complexity is amortized O(1) per request because each timestamp is pushed and popped once, and space is O(active keys * K). In production, guard per-key structures with sharded locks or Lua scripts in Redis and schedule periodic TTL eviction for stale user keys.",
    difficulty: "medium",
    tags: ["dsa", "sliding-window", "queues"],
    company_tags: ["Stripe", "Cloudflare"],
    estimated_minutes: 15,
    hint: "Pop expired timestamps from the head of a per-user deque before checking capacity.",
    model_answer_summary:
      "Amortized O(1) sliding log using per-key timestamp deques with periodic stale-key TTL cleanup.",
    is_premium: false
  },
  {
    categorySlug: "dsa",
    title: "K-Way Merge of Sorted Event Streams",
    body: "Given K sorted log streams arriving from independent shards (each lazily iterable), merge them in timestamp order with bounded memory and handle stalled shards gracefully.",
    expected_answer:
      "Maintain a min-heap of size K holding the head item (timestamp, streamIndex, value) from each active stream. Repeatedly pop the minimum element in O(log K), emit it, and pull the next item from that same stream, giving O(N log K) total time and O(K) auxiliary memory. To handle stalled shards without unbounded blocking, apply watermarks or per-shard read timeouts and buffer late arrivals separately.",
    difficulty: "medium",
    tags: ["dsa", "heap", "streaming"],
    company_tags: ["Datadog", "Google"],
    estimated_minutes: 15,
    hint: "A min-heap of size K keeps memory bounded regardless of total stream length.",
    model_answer_summary:
      "Min-heap k-way merge in O(N log K) time and O(K) space with watermarks for stalled shards.",
    is_premium: false
  },
  {
    categorySlug: "system-design",
    title: `Idempotent Webhook Delivery Pipeline (${year})`,
    body: "Design a webhook delivery platform sending 50M events/day to customer endpoints with retries, dead-letter queues, signature verification, and strict duplicate suppression.",
    expected_answer:
      "Persist incoming events in an outbox/queue keyed by a deterministic idempotency key and partition by customer_id to preserve per-tenant isolation. Delivery workers sign payloads with HMAC-SHA256 + timestamp headers, enforce short connect/read timeouts, and use exponential backoff with jitter on 5xx/429 responses while circuit-breaking persistently failing endpoints into a DLQ. Store delivery state transitions idempotently and expose replay APIs without blocking healthy tenants.",
    difficulty: "hard",
    tags: ["system-design", "webhooks", "idempotency", "queues"],
    company_tags: ["Stripe", "Shopify"],
    estimated_minutes: 25,
    hint: "Isolate noisy customer endpoints with per-tenant queues or circuit breakers so one slow endpoint cannot starve others.",
    model_answer_summary:
      "Partitioned queue, HMAC signing, jittered retries, per-tenant circuit breakers, and DLQ replay.",
    is_premium: false
  },
  {
    categorySlug: "system-design",
    title: `Multi-Tenant AI Gateway with Token Budgets (${year})`,
    body: "Design an API gateway fronting multiple LLM providers that streams SSE tokens, enforces per-org token budgets, caches semantic hits, and fails over across providers.",
    expected_answer:
      "Separate pre-flight quota reservation (Redis atomic Lua check using estimated prompt + max output tokens) from post-stream reconciliation using actual usage returned in the final SSE chunk. Stream responses via non-blocking async I/O without buffering whole completions, apply circuit breakers on provider 429/5xx error rates to route to secondary providers, and gate semantic caching strictly per tenant namespace to avoid cross-tenant data leaks.",
    difficulty: "hard",
    tags: ["system-design", "llm-infra", "streaming", "rate-limiting"],
    company_tags: ["OpenAI", "Anthropic", "Google"],
    estimated_minutes: 25,
    hint: "Reserve worst-case tokens before streaming, reconcile actual tokens at stream end, and isolate cache keys by tenant.",
    model_answer_summary:
      "Pre-flight Redis quota reservation, SSE passthrough, provider circuit-breaking, and tenant-scoped caching.",
    is_premium: false
  },
  {
    categorySlug: "frontend",
    title: "Race Conditions & Stale Closures in Search UI",
    body: "A React typeahead search box flickers and sometimes shows results for an older query when responses return out of order. Diagnose why and design a clean fix.",
    expected_answer:
      "Out-of-order network responses resolve after newer requests and overwrite state unless canceled or versioned. Fix by debouncing input, passing an AbortController signal into fetch/axios inside useEffect cleanup so superseded requests abort cleanly, and ignoring any late promise resolution using a request-sequence ref or TanStack Query's queryKey cancellation. Also ensure event handlers avoid stale state closures by using functional state updates or refs.",
    difficulty: "medium",
    tags: ["frontend", "react", "async", "concurrency"],
    company_tags: ["Meta", "Vercel"],
    estimated_minutes: 10,
    hint: "Combine AbortController cleanup with request sequence tracking or query-keyed caching.",
    model_answer_summary:
      "Debounce inputs, abort superseded fetches via AbortController, and guard state writes by request sequence.",
    is_premium: false
  },
  {
    categorySlug: "frontend",
    title: "Diagnosing & Fixing INP Regressions",
    body: "Your dashboard feels sluggish on filter clicks (INP > 350ms). Walk through how you profile the main thread and reduce Interaction to Next Paint below 200ms.",
    expected_answer:
      "Record a Performance trace in Chrome DevTools (or web-vitals attribution in production) to split INP into input delay, processing duration, and presentation delay. Reduce processing time by moving heavy sorting/aggregation off synchronous render paths, memoizing expensive child trees, virtualizing large tables, and deferring non-urgent state updates with startTransition or yielding with scheduler.yield()/setTimeout so the browser can paint feedback immediately.",
    difficulty: "medium",
    tags: ["frontend", "performance", "web-vitals"],
    company_tags: ["Google", "Linear"],
    estimated_minutes: 12,
    hint: "Break INP into input delay, handler duration, and presentation delay before picking optimizations.",
    model_answer_summary:
      "Profile INP phases, virtualize DOM lists, avoid synchronous main-thread work, and use transitions.",
    is_premium: false
  },
  {
    categorySlug: "database",
    title: "Zero-Downtime Postgres Schema & Index Migration",
    body: "You need to add a NOT NULL column with a default and a new composite index on a 400M-row Postgres orders table without blocking live checkout traffic.",
    expected_answer:
      "In Postgres 11+, adding a column with a constant default is metadata-only, whereas adding a CHECK/NOT NULL constraint or regular CREATE INDEX takes heavy locks. Create the index with CREATE INDEX CONCURRENTLY (outside a transaction block) so writes continue, add the constraint as NOT VALID first, then run VALIDATE CONSTRAINT in a separate step (ShareUpdateExclusiveLock, allowing reads/writes), and always set lock_timeout so queued DDL never piles up behind long queries.",
    difficulty: "hard",
    tags: ["database", "postgresql", "migrations", "locking"],
    company_tags: ["Stripe", "Supabase"],
    estimated_minutes: 15,
    hint: "Think about AccessExclusiveLock vs ShareUpdateExclusiveLock, CONCURRENTLY, and lock_timeout.",
    model_answer_summary:
      "Use lock_timeout, CREATE INDEX CONCURRENTLY, and NOT VALID + VALIDATE CONSTRAINT to avoid blocking writes.",
    is_premium: false
  },
  {
    categorySlug: "database",
    title: "Keyset vs. Offset Pagination Under Live Writes",
    body: "Users complain about duplicate or skipped rows when paging through an active feed using SQL OFFSET/LIMIT. Explain why this happens and implement a stable alternative.",
    expected_answer:
      "OFFSET N forces the database to scan and discard N rows (O(N) latency degradation) and shifts row positions whenever new rows are inserted or deleted above the page, causing duplicates or skips. Replace it with keyset (cursor) pagination using a deterministic tie-breaker sort like ORDER BY created_at DESC, id DESC with a WHERE (created_at, id) < ($cursorTs, $cursorId) filter backed by a composite index (created_at DESC, id DESC) for constant-time seeks.",
    difficulty: "medium",
    tags: ["database", "sql", "pagination", "indexes"],
    company_tags: ["Meta", "Shopify"],
    estimated_minutes: 10,
    hint: "Use a composite (timestamp, id) cursor and matching composite index instead of OFFSET.",
    model_answer_summary:
      "Keyset pagination on (created_at, id) eliminates O(N) scans and row-shift duplicates under live writes.",
    is_premium: false
  },
  {
    categorySlug: "behavioral",
    title: "Debugging an Ambiguous Production Incident",
    body: "Tell me about a production outage or elusive bug where logs were incomplete. How did you isolate the root cause and prevent recurrence?",
    expected_answer:
      "Describe the user impact and initial symptoms concisely, then walk step by step through hypothesis testing—how you ruled out red herrings using metrics, traces, or bisecting deploys, stabilized customer impact first (rollback/feature flag/mitigation), and verified the true root cause. Conclude with durable guardrails added afterward (alerts, regression tests, runbooks, or circuit breakers) and measurable improvement.",
    difficulty: "medium",
    tags: ["behavioral", "incident-response", "debugging", "ownership"],
    company_tags: ["Amazon", "Google"],
    estimated_minutes: 8,
    hint: "Separate immediate customer mitigation from root-cause verification and permanent follow-up fixes.",
    model_answer_summary:
      "Show structured hypothesis elimination, fast mitigation, verified root cause, and lasting engineering guardrails.",
    is_premium: false
  },
  {
    categorySlug: "hr",
    title: "Evaluating Trade-Offs When Choosing a Role",
    body: "What criteria matter most to you when choosing your next engineering team, and how do you handle competing priorities between speed and code quality?",
    expected_answer:
      "Give grounded criteria tied to ownership, engineering rigor, feedback loops, and real product impact rather than vague buzzwords. Frame speed vs. quality as risk-managed engineering: ship fast with small reversible changes where uncertainty is high, while protecting core invariants (auth, billing, data integrity, observability) with tests and explicit tech-debt paydown plans.",
    difficulty: "easy",
    tags: ["hr", "ownership", "engineering-culture"],
    company_tags: ["Stripe", "Microsoft"],
    estimated_minutes: 6,
    hint: "Distinguish reversible prototypes from high-risk invariants like data integrity and security.",
    model_answer_summary:
      "Tie role criteria to ownership and product impact, and balance speed vs quality by reversibility and risk.",
    is_premium: false
  }
];

const generatedQuestionSchema = z.array(
  z.object({
    categorySlug: z.enum(["dsa", "system-design", "frontend", "database", "behavioral", "hr"]),
    title: z.string().min(6),
    body: z.string().min(20),
    expected_answer: z.string().min(80),
    difficulty: z.enum(["easy", "medium", "hard"]),
    tags: z.array(z.string()).min(1),
    company_tags: z.array(z.string()).default([]),
    hint: z.string().min(10)
  })
);

const generateAnnualFreshQuestions = async (year: number): Promise<CuratedQuestionSeed[]> => {
  if (!(config.groqApiKey || config.geminiApiKey)) return [];

  const responseSchema = {
    type: "object",
    properties: {
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            categorySlug: {
              type: "string",
              enum: ["dsa", "system-design", "frontend", "database", "behavioral", "hr"]
            },
            title: { type: "string" },
            body: { type: "string" },
            expected_answer: { type: "string" },
            difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
            tags: { type: "array", items: { type: "string" } },
            company_tags: { type: "array", items: { type: "string" } },
            hint: { type: "string" }
          },
          required: [
            "categorySlug",
            "title",
            "body",
            "expected_answer",
            "difficulty",
            "tags",
            "company_tags",
            "hint"
          ]
        }
      }
    },
    required: ["questions"]
  };

  try {
    const parsed = await generateGeminiJson<{ questions?: unknown }>({
      systemInstruction:
        "You are a principal software engineer curating original, practical interview questions for an annual question bank refresh. Return valid JSON only.",
      prompt: `Generate 4 original, high-signal ${year} software engineering interview questions (1 system-design, 1 frontend, 1 database, 1 dsa).
Requirements:
- Original, realistic production scenarios reflecting ${year} engineering practices (no generic textbook LeetCode clichés).
- Detailed 3-5 sentence expected_answer with complexity, trade-offs, and failure modes.
- Concise hint and 2-3 relevant tags.`,
      temperature: 0.45,
      publicAnnualRefresh: true,
      validate: (value) => generatedQuestionSchema.parse((value as { questions: unknown }).questions),
      maxOutputTokens: 2000,
      responseSchema
    });

    const validated = generatedQuestionSchema.parse(parsed.questions ?? []);
    return validated.map((item) => ({
      ...item,
      title: item.title.includes(String(year)) ? item.title : `${item.title} (${year})`,
      estimated_minutes: item.categorySlug === "system-design" ? 25 : 12,
      model_answer_summary: item.expected_answer.slice(0, 220),
      is_premium: false
    }));
  } catch (error) {
    logger.warn(
      { year, reason: error instanceof Error ? error.message : String(error) },
      "Annual AI question generation skipped"
    );
    return [];
  }
};

export const getEditionStatus = async (year = new Date().getUTCFullYear()) => {
  const editionTag = editionTagForYear(year);
  const { count, error } = await supabase
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("is_published", true)
    .contains("tags", [editionTag]);

  if (error) {
    return { currentYear: year, editionTag, count: 0, autoUpdatesAnnually: true };
  }

  return {
    currentYear: year,
    editionTag,
    count: count ?? 0,
    autoUpdatesAnnually: true
  };
};

let refreshInFlight: Promise<{ year: number; insertedCount: number; alreadyPopulated: boolean }> | null =
  null;

export const ensureAnnualQuestionBank = async (
  year = new Date().getUTCFullYear(),
  options: { force?: boolean } = {}
): Promise<{ year: number; insertedCount: number; alreadyPopulated: boolean }> => {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const editionTag = editionTagForYear(year);
    const { data: existing, error: existingError } = await supabase
      .from("questions")
      .select("title")
      .eq("is_published", true)
      .contains("tags", [editionTag]);

    if (existingError) {
      logger.warn({ reason: existingError.message }, "Unable to inspect annual question edition");
      return { year, insertedCount: 0, alreadyPopulated: false };
    }

    const existingTitles = new Set((existing ?? []).map((row) => row.title.toLowerCase()));
    if (existingTitles.size >= 8 && !options.force) {
      return { year, insertedCount: 0, alreadyPopulated: true };
    }

    const { data: categories } = await supabase.from("categories").select("id, slug");
    const categoryIdBySlug = new Map((categories ?? []).map((c) => [c.slug, c.id]));

    const curated = buildOriginalCuratedBank(year);
    const aiFresh =
      existingTitles.size === 0 || options.force ? await generateAnnualFreshQuestions(year) : [];
    const combined = [...curated, ...aiFresh].filter((item) => !existingTitles.has(item.title.toLowerCase()));

    if (!combined.length) {
      return { year, insertedCount: 0, alreadyPopulated: true };
    }

    const rows = combined.map((item) => ({
      category_id: categoryIdBySlug.get(item.categorySlug) ?? null,
      title: item.title,
      body: item.body,
      expected_answer: item.expected_answer,
      rubric,
      difficulty: item.difficulty,
      tags: Array.from(new Set([...item.tags, editionTag, "curated"])),
      company_tags: item.company_tags,
      estimated_minutes: item.estimated_minutes,
      hint: item.hint,
      model_answer_summary: item.model_answer_summary,
      is_premium: item.is_premium,
      is_published: true
    }));

    const { data: inserted, error: insertError } = await supabase.from("questions").insert(rows).select("id");
    if (insertError) {
      logger.warn({ year, reason: insertError.message }, "Annual question refresh insert failed");
      return { year, insertedCount: 0, alreadyPopulated: false };
    }

    return {
      year,
      insertedCount: inserted?.length ?? rows.length,
      alreadyPopulated: false
    };
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
};
