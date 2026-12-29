import { config } from "../../config";
import { recordAiCall } from "../../lib/metrics";
import { CircuitBreaker, withRetry } from "../../lib/resilience";

interface GeminiPart {
  text?: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
  }>;
  usageMetadata?: {
    totalTokenCount?: number;
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
  error?: {
    message?: string;
  };
}

class GeminiHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryAfterHeader?: string | null
  ) {
    super(message);
    this.name = "GeminiHttpError";
  }
}

export interface GeminiCallInput {
  systemInstruction?: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  responseSchema?: unknown;
  model?: string;
  enableThinking?: boolean;
}

const geminiCircuitBreaker = new CircuitBreaker("gemini", 5, 30_000);

export const resetGeminiCircuitBreaker = () => {
  geminiCircuitBreaker.reset();
};

export const getGeminiCircuitState = () => geminiCircuitBreaker.getState();

const geminiEndpoint = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const buildThinkingConfig = (model: string, enableThinking?: boolean) => {
  if (enableThinking) return undefined;
  return model.includes("2.5") ? { thinkingBudget: 0 } : undefined;
};

const parseRetryDelayMs = (error: unknown): number | null => {
  if (!(error instanceof GeminiHttpError)) return null;
  if (error.retryAfterHeader) {
    const secs = Number(error.retryAfterHeader);
    if (Number.isFinite(secs) && secs >= 0) return Math.min(30_000, secs * 1000);
  }
  const match = error.message.match(/retry in ([0-9.]+)s/i);
  if (!match) return null;
  return Math.min(30_000, Math.ceil(Number(match[1]) * 1000) + 250);
};

const extractText = (response: GeminiResponse) => {
  const text = response.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  if (!text.trim()) {
    throw new Error(response.error?.message ?? "Gemini returned an empty response");
  }
  return text.trim();
};

const stripJsonFence = (value: string) => {
  const stripped = value
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const objectStart = stripped.indexOf("{");
  const objectEnd = stripped.lastIndexOf("}");
  const arrayStart = stripped.indexOf("[");
  const arrayEnd = stripped.lastIndexOf("]");

  if (objectStart !== -1 && objectEnd > objectStart) {
    return stripped.slice(objectStart, objectEnd + 1);
  }
  if (arrayStart !== -1 && arrayEnd > arrayStart) {
    return stripped.slice(arrayStart, arrayEnd + 1);
  }

  return stripped;
};

const callGeminiInternal = async (
  input: GeminiCallInput & { responseMimeType?: string }
): Promise<{ text: string; totalTokens: number }> => {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || config.geminiApiKey;
  if (!apiKey) {
    throw new Error("Gemini is not configured. Set GEMINI_API_KEY.");
  }

  const targetModel = input.model ?? config.geminiModel;
  const startedAt = Date.now();

  try {
    const result = await geminiCircuitBreaker.execute(() =>
      withRetry(
        async () => {
          const response = await fetch(geminiEndpoint(targetModel), {
            method: "POST",
            signal: AbortSignal.timeout(config.aiRequestTimeoutMs),
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey
            },
            body: JSON.stringify({
              systemInstruction: input.systemInstruction
                ? {
                    parts: [{ text: input.systemInstruction }]
                  }
                : undefined,
              contents: [
                {
                  role: "user",
                  parts: [{ text: input.prompt }]
                }
              ],
              generationConfig: {
                temperature: input.temperature ?? 0.2,
                maxOutputTokens: input.maxOutputTokens ?? 800,
                thinkingConfig: buildThinkingConfig(targetModel, input.enableThinking),
                responseMimeType: input.responseMimeType,
                responseSchema: input.responseSchema
              }
            })
          });

          const json = (await response.json().catch(() => ({}))) as GeminiResponse;
          if (response.ok) {
            const text = extractText(json);
            const totalTokens =
              json.usageMetadata?.totalTokenCount ??
              Math.ceil((input.prompt.length + (input.systemInstruction?.length ?? 0) + text.length) / 4);
            return { text, totalTokens };
          }

          throw new GeminiHttpError(
            json.error?.message ?? `Gemini request failed with status ${response.status}`,
            response.status,
            response.headers.get("retry-after")
          );
        },
        {
          maxAttempts: 4,
          baseDelayMs: config.nodeEnv === "test" ? 10 : 500,
          getRetryDelayMs: parseRetryDelayMs
        }
      )
    );
    recordAiCall({
      provider: "gemini",
      status: "ok",
      durationMs: Date.now() - startedAt,
      totalTokens: result.totalTokens
    });
    return result;
  } catch (error) {
    recordAiCall({
      provider: "gemini",
      status: "error",
      durationMs: Date.now() - startedAt,
      totalTokens: 0
    });
    throw error;
  }
};

export const generateGeminiText = async (input: GeminiCallInput): Promise<string> => {
  const { text } = await callGeminiInternal(input);
  return text;
};

export const generateGeminiJsonWithUsage = async <T>(
  input: GeminiCallInput
): Promise<{ data: T; totalTokens: number }> => {
  const { text, totalTokens } = await callGeminiInternal({ ...input, responseMimeType: "application/json" });
  return { data: JSON.parse(stripJsonFence(text)) as T, totalTokens };
};

export const generateGeminiJson = async <T>(input: GeminiCallInput): Promise<T> => {
  const { data } = await generateGeminiJsonWithUsage<T>(input);
  return data;
};
