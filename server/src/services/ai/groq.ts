import { config } from "../../config";
import { recordAiCall } from "../../lib/metrics";
import { recordAiUsageEvent } from "../admin/aiTelemetry";
import type { GeminiCallInput } from "./gemini";

// Groq strict mode requires closed objects and every field in required.
function strictSchema(value: unknown): unknown {
  const schema = value as { type: string; properties?: Record<string, unknown>; items?: unknown };
  if (schema.items) return { ...schema, items: strictSchema(schema.items) };
  if (!schema.properties) return schema;
  const properties = Object.fromEntries(
    Object.entries(schema.properties).map(([key, child]) => [key, strictSchema(child)])
  );
  return { ...schema, properties, required: Object.keys(properties), additionalProperties: false };
}

export async function callGroq(input: GeminiCallInput, json: boolean) {
  const model = input.live ? "openai/gpt-oss-20b" : "openai/gpt-oss-120b";
  const start = Date.now();
  let status: "ok" | "error" | "rate_limited" | "timeout" = "error";
  let totalTokens = 0;
  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(Math.min(config.aiRequestTimeoutMs, input.live ? 5000 : 15000)),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.groqApiKey },
      body: JSON.stringify({
        model,
        messages: [
          ...(input.systemInstruction ? [{ role: "system", content: input.systemInstruction }] : []),
          { role: "user", content: input.prompt }
        ],
        temperature: input.temperature,
        reasoning_effort: "low",
        max_completion_tokens: input.maxOutputTokens,
        response_format: !json
          ? undefined
          : input.responseSchema
            ? {
                type: "json_schema",
                json_schema: { name: "result", strict: true, schema: strictSchema(input.responseSchema) }
              }
            : { type: "json_object" }
      })
    });
    if (!response.ok) {
      if (response.status === 429) status = "rate_limited";
      throw Error("Groq HTTP " + response.status);
    }
    const body = (await response.json()) as {
      usage?: { total_tokens?: number };
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
    };
    totalTokens = body.usage?.total_tokens ?? 0;
    const choice = body.choices?.[0];
    const text = choice?.message?.content;
    if (typeof text !== "string" || !text.trim() || choice?.finish_reason === "length")
      throw Error("Incomplete response");
    const data: unknown = json ? JSON.parse(text) : text;
    if (json && (!data || typeof data !== "object" || Array.isArray(data))) throw Error("Expected object");
    input.validate?.(data);
    status = "ok";
    return { data, totalTokens, model };
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") status = "timeout";
    // Never forward provider error bodies or candidate content into logs.
    throw Error("Groq generation failed");
  } finally {
    const durationMs = Date.now() - start;
    recordAiCall({ provider: "groq", durationMs, totalTokens, status: status === "ok" ? "ok" : "error" });
    if (config.nodeEnv !== "test")
      void recordAiUsageEvent({
        provider: "groq",
        model,
        feature: input.live ? "mock_turn" : "structured_json",
        status,
        durationMs,
        totalTokens
      });
  }
}
