import OpenAI from "openai";
import { config } from "../../config";
import { recordAiCall } from "../../lib/metrics";
import { CircuitBreaker, withRetry } from "../../lib/resilience";

let openai: OpenAI | null = null;
const openAiCircuitBreaker = new CircuitBreaker("openai", 5, 30_000);

export const resetOpenAiCircuitBreaker = () => {
  openAiCircuitBreaker.reset();
};

export const getOpenAI = () => {
  const apiKey = process.env.OPENAI_API_KEY?.trim() || config.openaiApiKey;
  if (!apiKey) {
    throw new Error("OpenAI is not configured. Set OPENAI_API_KEY.");
  }

  openai ??= new OpenAI({
    apiKey,
    timeout: config.aiRequestTimeoutMs,
    maxRetries: 0
  });
  return openai;
};

export const executeOpenAiWithRetry = async <T>(fn: (client: OpenAI) => Promise<T>): Promise<T> => {
  const client = getOpenAI();
  return openAiCircuitBreaker.execute(() =>
    withRetry(() => fn(client), { maxAttempts: 3, baseDelayMs: config.nodeEnv === "test" ? 10 : 300 })
  );
};

export const generateEmbedding = async (input: string) => {
  const startedAt = Date.now();
  try {
    const response = await executeOpenAiWithRetry((client) =>
      client.embeddings.create({
        model: config.openaiEmbeddingModel,
        input
      })
    );
    recordAiCall({
      provider: "openai",
      status: "ok",
      durationMs: Date.now() - startedAt,
      totalTokens: response.usage?.total_tokens ?? Math.ceil(input.length / 4)
    });
    return response.data[0]?.embedding ?? [];
  } catch (error) {
    recordAiCall({
      provider: "openai",
      status: "error",
      durationMs: Date.now() - startedAt,
      totalTokens: 0
    });
    throw error;
  }
};

export const parseVector = (value: number[] | string | null | undefined): number[] | null => {
  if (!value) return null;
  if (Array.isArray(value)) return value.map(Number);

  const trimmed = value.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return null;

  return trimmed
    .slice(1, -1)
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((part) => Number.isFinite(part));
};

export const cosineSimilarity = (a: number[], b: number[]) => {
  if (!a.length || !b.length || a.length !== b.length) return null;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let index = 0; index < a.length; index += 1) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }

  if (normA === 0 || normB === 0) return null;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
};
