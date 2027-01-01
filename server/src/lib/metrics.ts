export type AiProviderName = "groq" | "gemini" | "openai" | "local-test-stub";

const LATENCY_BUCKETS_MS = [50, 100, 250, 500, 1000, 2500, 5000, 10_000];

const aiRequestsTotal = new Map<string, number>();
const aiTokensTotal = new Map<string, number>();
const aiLatencyBuckets = new Map<string, number[]>();
const aiLatencySum = new Map<string, number>();
const aiLatencyCount = new Map<string, number>();
const rateLimitHitsTotal = new Map<string, number>();

const escapeLabel = (value: string) => value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

export const recordAiCall = (input: {
  provider: AiProviderName;
  status: "ok" | "error";
  durationMs: number;
  totalTokens?: number;
}) => {
  const reqKey = `${input.provider}\u0000${input.status}`;
  aiRequestsTotal.set(reqKey, (aiRequestsTotal.get(reqKey) ?? 0) + 1);

  const safeTokens = Math.max(0, Math.floor(input.totalTokens ?? 0));
  aiTokensTotal.set(input.provider, (aiTokensTotal.get(input.provider) ?? 0) + safeTokens);

  const duration = Math.max(0, input.durationMs);
  const buckets =
    aiLatencyBuckets.get(input.provider) ?? Array.from({ length: LATENCY_BUCKETS_MS.length + 1 }, () => 0);
  LATENCY_BUCKETS_MS.forEach((bound, idx) => {
    if (duration <= bound) buckets[idx] += 1;
  });
  buckets[LATENCY_BUCKETS_MS.length] += 1;
  aiLatencyBuckets.set(input.provider, buckets);

  aiLatencySum.set(input.provider, (aiLatencySum.get(input.provider) ?? 0) + duration);
  aiLatencyCount.set(input.provider, (aiLatencyCount.get(input.provider) ?? 0) + 1);
};

export const recordRateLimitHit = (limiter: string) => {
  rateLimitHitsTotal.set(limiter, (rateLimitHitsTotal.get(limiter) ?? 0) + 1);
};

export const resetMetricsForTests = () => {
  aiRequestsTotal.clear();
  aiTokensTotal.clear();
  aiLatencyBuckets.clear();
  aiLatencySum.clear();
  aiLatencyCount.clear();
  rateLimitHitsTotal.clear();
};

export const renderPrometheusMetrics = (options?: {
  queueDepthByStatus?: Record<string, number>;
}): string => {
  const lines: string[] = [
    "# HELP interviewgpt_ai_requests_total Total AI provider requests partitioned by provider and status",
    "# TYPE interviewgpt_ai_requests_total counter"
  ];

  for (const [key, value] of aiRequestsTotal.entries()) {
    const [provider, status] = key.split("\u0000");
    lines.push(
      `interviewgpt_ai_requests_total{provider="${escapeLabel(provider)}",status="${escapeLabel(status)}"} ${value}`
    );
  }

  lines.push(
    "# HELP interviewgpt_ai_tokens_total Total estimated/reported AI tokens processed per provider",
    "# TYPE interviewgpt_ai_tokens_total counter"
  );
  for (const [provider, tokens] of aiTokensTotal.entries()) {
    lines.push(`interviewgpt_ai_tokens_total{provider="${escapeLabel(provider)}"} ${tokens}`);
  }

  lines.push(
    "# HELP interviewgpt_ai_latency_ms AI request latency in milliseconds per provider",
    "# TYPE interviewgpt_ai_latency_ms histogram"
  );
  for (const [provider, buckets] of aiLatencyBuckets.entries()) {
    const label = escapeLabel(provider);
    LATENCY_BUCKETS_MS.forEach((bound, idx) => {
      lines.push(`interviewgpt_ai_latency_ms_bucket{provider="${label}",le="${bound}"} ${buckets[idx]}`);
    });
    lines.push(
      `interviewgpt_ai_latency_ms_bucket{provider="${label}",le="+Inf"} ${buckets[LATENCY_BUCKETS_MS.length]}`
    );
    lines.push(`interviewgpt_ai_latency_ms_sum{provider="${label}"} ${aiLatencySum.get(provider) ?? 0}`);
    lines.push(`interviewgpt_ai_latency_ms_count{provider="${label}"} ${aiLatencyCount.get(provider) ?? 0}`);
  }

  lines.push(
    "# HELP interviewgpt_rate_limit_hits_total Rate limiter 429 rejections by limiter prefix",
    "# TYPE interviewgpt_rate_limit_hits_total counter"
  );
  for (const [limiter, hits] of rateLimitHitsTotal.entries()) {
    lines.push(`interviewgpt_rate_limit_hits_total{limiter="${escapeLabel(limiter)}"} ${hits}`);
  }

  lines.push(
    "# HELP interviewgpt_jobs_queue_depth Background jobs table count grouped by status",
    "# TYPE interviewgpt_jobs_queue_depth gauge"
  );
  for (const [status, depth] of Object.entries(options?.queueDepthByStatus ?? {})) {
    lines.push(`interviewgpt_jobs_queue_depth{status="${escapeLabel(status)}"} ${depth}`);
  }

  const mem = process.memoryUsage();
  lines.push(
    "# HELP process_resident_memory_bytes Resident set size memory in bytes",
    "# TYPE process_resident_memory_bytes gauge",
    `process_resident_memory_bytes ${mem.rss}`,
    "# HELP process_heap_used_bytes Process V8 heap used in bytes",
    "# TYPE process_heap_used_bytes gauge",
    `process_heap_used_bytes ${mem.heapUsed}`
  );

  lines.push("");
  return lines.join("\n");
};
